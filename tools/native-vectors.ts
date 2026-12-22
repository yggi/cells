/**
 * The native vectors (#1175, yggi/microcell#61): what a second reader of cells is held to. One vector a piece, for every
 * example and every seed instrument fragment, written to `fixtures/native/`:
 *
 *   npm run vectors:native
 *
 * Each `<id>.json` holds the piece's core text (decision 069), its bytecode in base64 (decision 139), the tree cells'
 * parser reads from that core (`tree`: each cell as `parse` gives it, with no spans and no field left at its default),
 * and its events over its first 40 s as `src/engine/snapshot.test.ts` hashes them (numbers to 9 significant digits, in
 * the snapshot's order), in plain JSON so a reader can diff them. An instrument's vector also says which voice was
 * pressed, and `<id>.f32` is its mono render: one key pressed at 0 and let go at `RELEASE`, `SECONDS` at `RATE`, as
 * little-endian float32, pressed into `pressedPiece` (the core with a card that rests, `press.load`) so that the key
 * sounds alone. `index.json` lists them with the bytecode's version and dictionary.
 *
 * A processor of `docs/language/processors.md` (#1238) is played over the keys instead: `HELD_TIMELINE`, keys struck and
 * let go over 8 s, each change loaded into the live player at its time (`withHeldNotes(…, { into: 'in' })`, decision
 * 128), and its vector holds the timeline and the notes the player plays (`onsets`: each note's start and end in
 * seconds, its voice, frequency and level), as they go out through its `map=midi` card. A lasting note (a line stepped by
 * the keys, #1234) ends where the next load takes over, where the player lets it go.
 *
 * The events are the core's, not the source's: the core plays the same (S1, `core.slow.test.ts`), and it is the core a
 * device is sent. A device has no library, so a core stands alone (#1201): an instrument's `from` lines are written in
 * (`coreFragment`'s `standalone`), an example's declaration goes, and the events and the render are compiled with none. `native-vectors.slow.test.ts` fails when a vector is stale.
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { toCore } from '../src/engine/core';
import { BYTECODE_VERSION, dictionaryHash, encode } from '../src/engine/core/bytecode';
import { compileSource } from '../src/engine/compile';
import { EXAMPLES } from '../src/engine/examples';
import { parse } from '../src/engine/parser';
import { createPlayer } from '../src/engine/player';
import { codeShifts } from '../src/engine/program';
import { eventsBetween, plan } from '../src/engine/realize';
import { withHeldNotes } from '../src/engine/heldnotes';
import { DEFAULT_WINDOW } from '../src/engine/player';
import { coreFragment } from '../src/repository/corefragment';
import { LIBRARY, ofFacet, resolveSeed } from '../src/repository/library';

/** Where the vectors are written. */
export const NATIVE = 'fixtures/native';
/** The span of a piece's events (s), the snapshot's. */
export const EVENTS_SECONDS = 40;
/** An instrument's render: its rate (Hz), its length (s), and when its key is let go (s); 52 renders of half a second keep the set under the 20 MB bound (the events are 12 MB of it, 2026-12-18). */
export const RATE = 48000;
export const SECONDS = 0.5;
export const RELEASE = 0.25;
/** The size of a render's chunk, the live player's window. */
const CHUNK = 2048;

const O = { resolve: resolveSeed, library: LIBRARY };

/** Plain data: maps and sets in a fixed order, numbers to 9 significant digits (`snapshot.test.ts`'s `plain`). */
export function plain(x: unknown): unknown {
  if (typeof x === 'number') return Number.isFinite(x) ? +x.toPrecision(9) : String(x);
  if (x instanceof Map) return [...x.entries()].map(([k, v]) => [String(k), plain(v)]).sort((a, b) => (a[0]! < b[0]! ? -1 : 1));
  if (x instanceof Set) return [...x].map(String).sort();
  if (Array.isArray(x)) return x.map(plain);
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, plain(v)]));
  return x;
}

/** The events in the snapshot's order: by onset to 9 digits, then voice, then pitch, then the event's own text. */
function sorted<E extends { readonly at: number; readonly voice: string; readonly freq: number }>(events: readonly E[]): unknown[] {
  const keyed = events.map((e) => ({ p: plain(e), at: plain(e.at) as number, freq: plain(e.freq) as number, voice: e.voice }));
  const by = <T>(a: T, b: T) => (a < b ? -1 : a > b ? 1 : 0);
  const text = new Map(keyed.map((k) => [k, JSON.stringify(k.p)]));
  return keyed.sort((a, b) => by(a.at, b.at) || by(a.voice, b.voice) || by(a.freq, b.freq) || by(text.get(a)!, text.get(b)!)).map((k) => k.p);
}

/** A field at its default says nothing: nulls, `false`, empty lists and records, a token's 1s, and every span. */
function bare(x: unknown): unknown {
  if (Array.isArray(x)) return x.map(bare);
  if (x && typeof x === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(x)) {
      // (`sets`, what a control is called where `key` says only its kind, #1282: a frontend's word, no reader's)
      if (k === 'span' || k === 'paramSpans' || k === 'sets' || v === null || v === undefined || v === false) continue;
      if ((k === 'repeat' || k === 'subdivide' || k === 'elongate') && v === 1) continue;
      const b = bare(v);
      if (Array.isArray(b) ? b.length === 0 : b && typeof b === 'object' && Object.keys(b).length === 0) continue;
      out[k] = b;
    }
    return out;
  }
  return x;
}

/** The tree cells' parser reads from a core text: its cells, bare. */
export function treeOf(core: string): unknown {
  return plain(bare(parse(core).cells));
}

/** A piece's events over its first `EVENTS_SECONDS`, plain and in order. */
export function eventsOf(core: string): unknown[] {
  const result = compileSource(core);
  return sorted(eventsBetween(plan(result, codeShifts(result)), 0, EVENTS_SECONDS));
}

/** The names an instrument's core may be pressed by, in order: its signature's heads, then every cell it defines. */
function voicesOf(core: string): string[] {
  const [first = '', ...rest] = core.split('\n');
  const heads = first.split(/\bfrom\b/)[0]!.match(/&[A-Za-z_]\w*/g) ?? [];
  const cells = rest.map((l) => /^&([A-Za-z_]\w*)/.exec(l)?.[1]).filter((n): n is string => !!n);
  return [...new Set([...heads.map((h) => h.slice(1)), ...cells])];
}

/**
 * The piece a key is pressed into: the core, and a card playing the voice under a line that rests, as a host plays an
 * instrument by hand. Loaded alone, a core plays each of its voices as a drone (decision 028), so every member of a kit
 * would sound at 0 under the key; on the card it is silent until the key, which sounds as the card's line plays the
 * voice, at its own level (`postgain=.4`: a master of 1 at the card’s scale).
 */
export function pressedPiece(core: string, voice: string): string {
  return `${core}\n&pressRest step=1 ~\n&pressOut map=sample postgain=.4 [&pressRest * &${voice}]`;
}

/** An instrument's render: its first voice that takes a key, the key (the voice's 0) pressed at 0 into `pressedPiece` and let go at `RELEASE`. */
export function pressOf(core: string): { voice: string; load: string; mix: Float32Array } {
  const total = Math.round(SECONDS * RATE);
  for (const voice of voicesOf(core)) {
    const load = pressedPiece(core, voice);
    const player = createPlayer();
    if (!player.load(load, 0).ok) throw new Error(`the piece pressed into doesn't load: ${load.slice(0, 80)}`);
    if (!player.press(voice, undefined, 1, 0).ok) continue;
    const mix = new Float32Array(total);
    let released = false;
    for (let at = 0; at < total; at += CHUNK) {
      const n = Math.min(CHUNK, total - at);
      if (!released && (at + n) / RATE > RELEASE) released = player.release(voice, undefined, RELEASE) || true;
      mix.set(player.render(n).mix[0]!, at);
    }
    return { voice, load, mix };
  }
  throw new Error(`no voice of the instrument takes a key: ${core.slice(0, 80)}`);
}

/**
 * The keys a processor's vector is played over (#1238): at 120 bpm, 8 s, 9 keys. A chord struck, a key added to it, one
 * let go mid-step, all let go; a key alone, two added mid-step; another alone, one added mid-step; all let go. Each is
 * the keys held from `at` (s), MIDI notes in the order struck, and their velocities.
 */
export const HELD_TIMELINE: readonly { readonly at: number; readonly keys: readonly number[]; readonly velocities: readonly number[] }[] = [
  { at: 0, keys: [60, 64, 67], velocities: [100, 100, 100] },
  { at: 1, keys: [60, 64, 67, 72], velocities: [100, 100, 100, 90] },
  { at: 2.06, keys: [60, 67, 72], velocities: [100, 100, 90] },
  { at: 3, keys: [], velocities: [] },
  { at: 3.5, keys: [62], velocities: [80] },
  { at: 4.03, keys: [62, 65, 69], velocities: [80, 70, 70] },
  { at: 5, keys: [57], velocities: [110] },
  { at: 6.07, keys: [57, 55], velocities: [110, 60] },
  { at: 7, keys: [], velocities: [] },
];
/** How long a processor's vector plays (s). */
export const HELD_SECONDS = 8;

/** The processors of events of `docs/language/processors.md` over the keys: each one's text that reads `&in` and plays out through `map=midi`, by its heading. */
export function processorTexts(page = readFileSync('docs/language/processors.md', 'utf8')): Map<string, string> {
  const out = new Map<string, string>();
  for (const part of page.split(/^## /m).slice(1)) {
    const name = part.split('\n')[0]!.trim();
    const code = [...part.matchAll(/```cells\n([\s\S]*?)```/g)].map((m) => m[1]!).find((c) => /^&in\b/m.test(c) && /map=midi/.test(c));
    if (code) out.set(name, code);
  }
  return out;
}

/** A processor's core played over the keys (`HELD_TIMELINE`) on the live player: its notes, each change loaded at its time. */
export function heldOf(core: string, timeline: typeof HELD_TIMELINE = HELD_TIMELINE): unknown[] {
  const player = createPlayer({ probe: true });
  const at = (s: number) => Math.round(s * RATE);
  let next = 0;
  const total = at(HELD_SECONDS);
  for (let frame = 0; frame < total; frame += DEFAULT_WINDOW) {
    // (each change asked for in the window it falls in, as a host's keys are: the player takes it over there)
    while (next < timeline.length && at(timeline[next]!.at) < frame + DEFAULT_WINDOW) {
      const { at: t, keys, velocities } = timeline[next++]!;
      const loaded = player.load(withHeldNotes(core, keys, velocities, { into: 'in' }), t);
      if (!loaded.ok) throw new Error(`the processor doesn't load over ${keys}: ${core.slice(0, 80)}`);
    }
    player.render(Math.min(DEFAULT_WINDOW, total - frame));
  }
  // (a lasting note, a drone's, is let go where a later piece takes over, #1234, one that doesn't tie it, #1244: its end
  // is that frame, not the drone's)
  const released = player.released();
  return player.onsets().map((o) => {
    const start = o.frame / RATE;
    const go = released.findIndex((r) => r.frame > o.frame && r.voice === o.voice && Math.abs(1200 * Math.log2(r.freq / o.freq)) < 1);
    const over = go < 0 ? undefined : released.splice(go, 1)[0]!.frame / RATE;
    const end = o.end === null ? null : o.end / RATE > HELD_SECONDS ? Math.min(o.end / RATE, over ?? Infinity) : o.end / RATE;
    return plain({ at: start, end, voice: o.voice, freq: o.freq, level: o.level }) as unknown;
  });
}

const base64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');
const json = (x: unknown) => JSON.stringify(x) + '\n';

/** Every vector, by its file name: the examples', then the instruments', then the index. */
export function vectors(only?: ReadonlySet<string>): Map<string, string | Uint8Array> {
  const files = new Map<string, string | Uint8Array>();
  const index: { id: string; kind: string; voice?: string }[] = [];
  const one = (id: string, kind: 'example' | 'instrument', coreOf: () => string) => {
    if (only && !only.has(id)) return;
    const core = coreOf();
    const vector: Record<string, unknown> = { id, kind, core, bytecode: base64(encode(core)), tree: treeOf(core), events: eventsOf(core) };
    if (kind === 'instrument') {
      const { voice, load, mix } = pressOf(core);
      vector.press = { voice, load, key: null, velocity: 1, at: 0, release: RELEASE, seconds: SECONDS, rate: RATE };
      files.set(`${id}.f32`, new Uint8Array(mix.buffer));
      index.push({ id, kind, voice });
    } else index.push({ id, kind });
    files.set(`${id}.json`, json(vector));
  };
  for (const [key, { source }] of Object.entries(EXAMPLES)) one(key, 'example', () => toCore(source, O).source);
  for (const f of ofFacet('instrument')) one(f.id, 'instrument', () => coreFragment(f.text, { ...O, standalone: true }).source);
  for (const [name, text] of processorTexts()) {
    const id = `processor-${name.toLowerCase().replace(/\s+/g, '-')}`;
    if (only && !only.has(id)) continue;
    // (cored up to its signature: the stand-ins keep their names, so a host holds the keys in &in)
    const core = toCore(text, { ...O, interface: 'signature' }).source;
    const held = { bpm: 120, seconds: HELD_SECONDS, rate: RATE, window: DEFAULT_WINDOW, into: 'in', timeline: HELD_TIMELINE };
    files.set(`${id}.json`, json({ id, kind: 'processor', core, bytecode: base64(encode(core)), tree: treeOf(core), held, notes: heldOf(core) }));
    index.push({ id, kind: 'processor' });
  }
  if (!only)
    files.set(
      'index.json',
      JSON.stringify(
        {
          bytecode: BYTECODE_VERSION,
          dictionary: dictionaryHash().toString(16),
          events: EVENTS_SECONDS,
          render: { rate: RATE, seconds: SECONDS, release: RELEASE },
          vectors: index,
        },
        null,
        1,
      ) + '\n',
    );
  return files;
}

if (import.meta.url === pathToFileURL(process.argv[1]!).href) {
  const files = vectors();
  rmSync(NATIVE, { recursive: true, force: true });
  mkdirSync(NATIVE, { recursive: true });
  for (const [name, content] of files) writeFileSync(join(NATIVE, name), content);
  const bytes = [...files.values()].reduce((n, c) => n + (typeof c === 'string' ? Buffer.byteLength(c) : c.length), 0);
  console.log(`${NATIVE}: ${readdirSync(NATIVE).length} files, ${(bytes / 1e6).toFixed(1)} MB`);
}
