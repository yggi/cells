/**
 * Sameness: do two texts sound the same, at some rung of decision 050's ladder? The sound rungs (S); the text rungs (E)
 * are `identity.ts`'s. Every tool that rewrites a piece promises S1 (decision 049): Migrate, Normalise and Shorten check a
 * rewrite against it before they offer or apply it. Lifted out of `shorten/harness.ts` (#155). Pure.
 *
 *  - S1 `soundsIdentical`: every event alike to the ear (decision 070, `HEARD`), voice (by its sound, and on a MIDI card
 *    what it sends: decision 057), onset, length, pitch, gains, bends, levels, moving parameters, envelope, a noise by its
 *    colour and level; and a sound tape's read head, which plays no event, by what it plays back (#1242); the snapshot's hashes stay exact, stricter than S1; over
 *    the whole piece (`wholeWindow`): what the tools check a rewrite by. `samePiece` is S1 over the first minute, kept for the tests of equal spellings and its public subpath.
 *  - S2 `playsSameNotes`: every event's voice (as S1 reads it), onset, length and pitch alike to the ear, gains and the rest free.
 *  - S3 `sameNotes`: the named cells' flattened steps alike.
 *  - `residual`: where S2 fails, the notes each text plays that the other doesn't (#967), read by the same matcher, so
 *    `playsSameNotes(a, b)` is `residual(a, b)` empty (law L22).
 *  - `soundResidual` and `stepsResidual` do the same for S1 and S3 (#985): each rung's remainder, empty exactly where the
 *    rung holds (laws L25, L26).
 */
import { compileSource } from './compile';
import { cellId } from './ids';
import { codeShifts, type CompileOptions, type Output, type Ring } from './program';
import { eventsBetween, outputPlays, plan, returnGains } from './realize';
import { SILENT } from './silence';
import { flatten } from './flatten';
import { pieceTime } from './duration';
import { CELL_PARAMS, NOT_HEARD, PARAMS, PROCESSORS } from './attributes';
import { channelTable, midiNote, router, routesOf } from './midi';
import { asWritten, laidAt } from './knobs';
import { knobNumber, type ParamTrack } from './series';
import { readersOf, readIn } from './places';
import { tapeSpeeds } from './schedule';

type Result = ReturnType<typeof compileSource>;

/** A cell's flattened steps as S3 reads each: its place, its length, its value moved, the table it reads, in order. */
const stepsOf = (r: Result, name: string): string[] =>
  flatten(r, name, codeShifts(r)).map((e) => `${e.step.toFixed(6)}:${e.duration.toFixed(6)}:${e.value + e.alter + (e.transpose ?? 0)}:${e.table}`);

/** S3: do these cells play the same notes (value, place, length) in both programs? Their `from` lines read through `options`. */
export function sameNotes(a: string, b: string, names: readonly string[], options: CompileOptions = {}): boolean {
  try {
    const ra = compileSource(a, undefined, options);
    const rb = compileSource(b, undefined, options);
    if (!rb.ok) return false;
    return names.every((n) => stepsOf(ra, n).join(' ') === stepsOf(rb, n).join(' '));
  } catch {
    return false;
  }
}

/**
 * How many seconds two spellings are compared over: the tools' check and the tests of equal spellings use the same. A minute is
 * the longest cycle of most pieces (the longest layers, a day in the sun pieces or twenty minutes in Royal, are never run to the end).
 */
export const SAMENESS_SECONDS = 60;

/**
 * What a listener can't tell apart (decision 070, #483): each threshold a fraction of the smallest difference people hear
 * in the best conditions, so two texts S1 calls identical sound alike to every listener, not to most. The sources and the
 * fractions are the decision's.
 *  - `cents`: pitch, a note's, a bend's and a voice's own, 0.5 cent (the frequency JND is about 2 to 5 cents for tones
 *    in the middle of hearing, 0.2 to 0.3 %: Wier, Jesteadt & Green 1977; Moore 2012).
 *  - `db`: level, per channel, 0.1 dB (the intensity JND is about 0.5 to 1 dB: Jesteadt, Wier & Green 1977; an
 *    interaural level difference about 0.5 to 1 dB: Mills 1960).
 *  - `seconds`: where a note starts and ends, 0.25 ms (two onsets about 1 to 2 ms apart are heard as two: Zera & Green
 *    1993; a gap in noise about 2 to 3 ms: Fitzgibbons & Wightman 1982).
 *  - `silent`: an amplitude below −100 dB is none.
 */
export const HEARD = { cents: 0.5, db: 0.1, seconds: 0.00025, silent: SILENT } as const;

/** A frequency ratio of `HEARD.cents`: how far apart two numbers inside an event or a voice's sound may be, relatively. */
const RELATIVE = 2 ** (HEARD.cents / 1200) - 1;

/** Two numbers no listener tells apart where their unit isn't known (a cutoff in Hz, an envelope's seconds, a bend's cents): within `HEARD.seconds` absolutely, or the pitch threshold relatively. */
const near = (a: number, b: number) => a === b || Math.abs(a - b) <= HEARD.seconds + RELATIVE * Math.max(Math.abs(a), Math.abs(b));

/** Two values alike to the ear: numbers `near`, strings and the rest equal, arrays and records alike throughout. */
function alike(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') return near(a, b);
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return a === b;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a).filter((k) => (a as Record<string, unknown>)[k] !== undefined);
  const kb = Object.keys(b).filter((k) => (b as Record<string, unknown>)[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => alike((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/** Two pitches within `HEARD.cents`. */
const samePitch = (a: number, b: number) => a === b || (a > 0 && b > 0 && Math.abs(1200 * Math.log2(a / b)) <= HEARD.cents);
/** Two amplitudes within `HEARD.db`, of one sign (a polarity: an inverted voice cancels another), or both silent. */
const sameLevel = (a: number, b: number) =>
  Math.abs(a) < HEARD.silent ? Math.abs(b) < HEARD.silent : Math.abs(b) >= HEARD.silent && Math.sign(a) === Math.sign(b) && Math.abs(20 * Math.log10(a / b)) <= HEARD.db;

/** The noises a voice can be (`s=`): heard by their colour, level and filters, never by their samples or a pitch. */
const NOISES: ReadonlySet<string> = new Set(['white', 'pink', 'brown']);

/**
 * One event as two pieces are compared. Its voice is read by what it sounds like (`soundOf`, decision 057), numbered by
 * the class of voices alike to the ear across both texts, not by its name (#186) or its place among the voices: a voice
 * renamed sounds identical, as a renamed text is E2; two voices' names swapped don't, unless they sound alike; and two
 * voices alike merged into one sound as the two did. A noise has no pitch: its frequency and bends aren't heard.
 */
interface Heard {
  readonly voice: number;
  /** The voice's name in its own text, for a residual to say (no comparison reads it). */
  readonly name: string;
  readonly at: number;
  readonly dur: number;
  /** Its pitch, or null for a noise. */
  readonly freq: number | null;
  /** Its level per channel: the gains of every event alike in all else, summed (one note in both channels is two, one in each). */
  readonly gains: readonly [number, number];
  /** Bends (none for a noise), levels, moving parameters and envelope. */
  readonly rest: unknown;
  /** What MIDI out sends of it. */
  readonly sent: string;
}

type Event = ReturnType<typeof eventsBetween>[number];
/** A number as the snapshot reads it, to 9 significant digits (`snapshot.test.ts`): the exact pass's, before the heard one. */
const nine = (_: string, v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? +v.toPrecision(9) : v);

/**
 * A voice's attributes S1 doesn't read in its sound: those its events already carry (its gain and pan in their gains, its
 * legato in their lengths), and what no listener hears (`NOT_HEARD`, an instrument's `range=` among them): a copy of an
 * instrument that writes one sounds as its voice written out.
 */
const IN_EVENTS: ReadonlySet<string> = new Set(['gain', 'pan', 'legato', ...NOT_HEARD]);

/** A cell's sound parameters as S1 reads them: each fixed one with its value, each moving one with its range and what moves it. */
type Sounding = readonly [readonly (readonly unknown[])[], readonly (readonly unknown[])[]];

/**
 * What a note's voice sounds like where it is heard (decision 067): through the instruments its output plays through. What
 * the first of them do that the voice doesn't write itself, and that is alike on each voice as on their sum, is read as the
 * voice's own (filtering a sum is the sum of the filtered); the rest as a module after it.
 */
function heardThrough(own: unknown, o: Output, stage: (name: string) => Sounding | null): { readonly sound: unknown; readonly own: ReadonlySet<string> } {
  const taken = new Set<string>();
  const through = [...o.through].reverse();
  let sound = own as unknown[];
  let i = 0;
  for (; i < through.length; i++) {
    const line = stage(through[i]!);
    if (!line) continue;
    const [params, moving] = [sound[PARAMS_AT], sound[PARAMS_AT + 1]] as Sounding;
    const keys = [...line[0], ...line[1]].map(([k]) => k);
    if (o.places?.some((p) => p.mix === through[i]) || [...params, ...moving].some(([k]) => keys.includes(k))) break;
    const by = (a: readonly unknown[], b: readonly unknown[]) => String(a[0]).localeCompare(String(b[0]));
    sound = [...sound.slice(0, PARAMS_AT), [...params, ...line[0]].sort(by), [...moving, ...line[1]].sort(by), ...sound.slice(PARAMS_AT + 2)];
    taken.add(through[i]!);
  }
  const rest = through.slice(i).flatMap((n) => stage(n) ?? []);
  return { sound: rest.length ? [sound, rest, o.places?.map((p) => p.gains) ?? []] : sound, own: taken };
}
/** Where `soundOf` puts a voice's parameters. */
const PARAMS_AT = 9;

/**
 * What a voice sounds like apart from the events it plays (decision 057): every attribute of its cell that shapes its
 * sound, the cells those name read the same way in their turn (an `env=`, an `fm=`, a `map=` table, a moving parameter's
 * factors), its own braid as its steps flatten. No name enters it, so a voice renamed, or two voices alike merged into
 * one, sound as they did. A noise's pitch doesn't: its frequency, glide and braid are left out (decision 070).
 */
function soundOf(r: Result): { readonly voice: (name: string) => unknown; readonly stage: (name: string) => Sounding | null } {
  const shifts = codeShifts(r);
  const memo = new Map<string, unknown>();
  /** What a cell's line does to a sound: its parameters, and what moves them. */
  const lineOf = (name: string, held: ReadonlyMap<string, number>, ref: (n: string | null) => unknown): Sounding => {
    const c = r.cells.get(name)!;
    const all = [...Object.entries(c.params), ...held];
    // (an echo sent nothing, delay=0, is no echo: its time and feedback with it; delaytime= alone opens one, and is heard)
    const noEcho = all.some(([k, v]) => k === 'delay' && v === 0);
    const params = all
      .filter(([k, v]) => !IN_EVENTS.has(k) && UNWRITTEN[k] !== v && !(noEcho && ECHO.has(k)))
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => [k, typeof v === 'string' && CELL_PARAMS.has(k) ? ref(v) : v]);
    // (a moving parameter's knobs folded into its range, `lo..lo+(hi−lo)·k`: the same curve, `pitch=0..40 * &punch * &env`
    // with &punch .6 is `pitch=0..24 * &env`)
    const moving = Object.entries(c.paramCells)
      .filter(([k]) => !held.has(k))
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, m]) => {
        const k1 = m.factors.reduce((a, f) => a * (knobNumber(r, f) ?? 1), 1);
        const range = m.range && k1 !== 1 ? [m.range[0], m.range[0] + (m.range[1] - m.range[0]) * k1] : m.range;
        return [k, range, m.factors.filter((f) => knobNumber(r, f) === null).map((f) => ref(f))];
      });
    return [params, moving];
  };
  const of = (name: string, seen: ReadonlySet<string>): unknown => {
    if (memo.has(name)) return memo.get(name);
    const c = r.cells.get(name);
    if (!c || seen.has(name)) return c ? '(loop)' : name;
    const inner = new Set([...seen, name]);
    const ref = (n: string | null) => (n ? of(n, inner) : null);
    const noise = NOISES.has(String(c.params.s));
    // (a parameter knobs alone hold is the number they hold it at, as if written: `knobHeld`)
    const held = knobHeld(r, name);
    // (an envelope by its four values, however its slots are written: `.8 .5 .8 1.5`, or `attack=0..4 * &k …` with &k .2)
    const slots = c.map?.kind === 'adsr' && Object.keys(c.paramCells).every((k) => held.has(k)) ? adsrHeld(r, name, held) : null;
    if (slots) {
      memo.set(name, slots);
      return slots;
    }
    const [params, moving] = lineOf(name, held, ref);
    const steps = noise ? [] : flatten(r, name, shifts).map((e) => [e.step, e.duration, e.value + e.alter + (e.transpose ?? 0)]);
    const out = [
      c.map?.kind === 'table' ? ref(c.map.table) : c.map,
      // (a noise's pitch isn't heard: its frequency, whether it loops, its braid's length and its glide)
      noise ? null : c.freq,
      noise ? null : c.loops,
      noise ? null : c.steps,
      noise ? null : c.glide,
      c.oneshot,
      c.kit,
      ref(c.env),
      // (its pitch= is not: a cell read as pitch= joins every product the voice is in as a term of its sum, so its
      // bends are in the events, as `(&t + &vib) * &lead`'s are, decision 068; a per-note shape, pitch=0..30 * &(…),
      // is a moving parameter, read above)
      c.exciters ?? null,
      params,
      moving,
      steps,
    ];
    if (!seen.size) memo.set(name, out);
    return out;
  };
  const lines = new Map<string, Sounding | null>();
  const stage = (name: string): Sounding | null => {
    if (!lines.has(name)) {
      const line = r.cells.has(name) ? lineOf(name, knobHeld(r, name), (n) => (n ? (r.cells.get(n)?.mix ? '(mix)' : of(n, new Set([name]))) : null)) : null;
      const does = line && [...line[0], ...line[1]].some(([k]) => PROCESSORS.has(String(k)));
      lines.set(name, does ? line : null);
    }
    return lines.get(name)!;
  };
  return { voice: (name) => of(name, new Set()), stage };
}

/**
 * A voice's parameters held by knobs alone (decision 123, #1129): a moving parameter every factor of which is a cell of
 * one number on no clock (`lpf=0..6000 * &cutoff` with `&cutoff .1`), by the number they hold it at. It moves only when
 * a host turns a knob, and a knob turned is the piece with that number written (decision 122's law), so S1 hears it as
 * the number written (`lpf=600`): in the voice's sound, and in its events, where it is a track of that one value.
 */
function knobHeld(r: Result, voice: string): ReadonlyMap<string, number> {
  const out = new Map<string, number>();
  for (const [k, pc] of Object.entries(r.cells.get(voice)?.paramCells ?? {})) {
    const held = pc.factors.map((f) => asWritten(r, f, { signed: !!PARAMS[k]?.signed, share: !!pc.range }));
    if (!held.length || held.some((w) => w === null)) continue;
    out.set(k, laidAt(pc.range, held as number[]));
  }
  return out;
}

/** An envelope's four values (map=adsr), its slots knobs hold read at their numbers (`knobHeld`); null where one isn't a number. */
function adsrHeld(r: Result, name: string, held: ReadonlyMap<string, number>): unknown {
  const c = r.cells.get(name)!;
  const v = c.units.map((u) => (u.atom.kind === 'note' ? u.atom.value : NaN));
  const at = ['attack', 'decay', 'sustain', 'release'].map((k, i) => held.get(k) ?? v[i]!);
  return at.length === 4 && at.every((x) => Number.isFinite(x)) ? ['adsr', ...at] : null;
}

/**
 * An event's moving parameters, those knobs hold (`knobHeld`) left out where the track holds their number: null where none is
 * left. Its voice's, with those of the instruments heard as its own (`heardThrough`), then the others' by their place.
 */
function eventParams(r: Result, e: Event, own: ReadonlySet<string>, memo: Map<string, ReadonlyMap<string, number>>): Event['params'] | null {
  const left: [string, ParamTrack][] = [];
  const take = (cell: string, params: Event['params'], at: string) => {
    if (!params) return;
    let held = memo.get(cell);
    if (!held) memo.set(cell, (held = knobHeld(r, cell)));
    const holds = (t: ParamTrack, v: number) => t.kind === 'points' && t.points.every((x) => near(x.value, v));
    for (const [k, t] of Object.entries(params)) if (!(held.has(k) && holds(t, held.get(k)!))) left.push([at + k, t]);
  };
  take(e.voice, e.params, '');
  if (e.ring) take(e.ring.voice, e.ring.params, '*');
  (e.through ?? []).forEach((x, i) => take(x.instrument, x.params, own.has(x.instrument) ? '' : `${i}:`));
  return left.length ? Object.fromEntries(left.sort(([a], [b]) => a.localeCompare(b))) : null;
}

/**
 * A voice's parameters at the value they play when not written (decision 070 §5, #1129): a filter's Q at 1, which the
 * renderer starts it at, and no send to the reverb or the echo (an echo sent nothing takes its time and feedback with it,
 * while `delaytime=` alone opens one at its default send). A voice that writes one renders bit for bit as one that
 * doesn't, so S1 reads it as not written: an engine's `res` or `space` macro at its bottom is the voice without it.
 */
const UNWRITTEN: Readonly<Record<string, number>> = { lpq: 1, hpq: 1, bpq: 1, lpkey: 0, hpkey: 0, bpkey: 0, low: 0, mid: 0, high: 0, room: 0, delay: 0 };
/** An echo's own settings: unheard where it is sent nothing (`delay=0`). */
const ECHO: ReadonlySet<string> = new Set(['delaytime', 'delayfeedback']);

/** How two lists of events are compared: all of each (S1), or the notes they play (S2: voice, onset, length, pitch). */
type Reading = 'whole' | 'note';

/**
 * Two texts heard side by side, read as `reading` says, from 0 to `until` seconds: whether the exact pass already finds them
 * alike, and each one's events as heard (computed when asked). Null where either doesn't compile.
 */
function hearBoth(
  a: string | Result,
  b: string | Result,
  until: number | ((ra: Result, rb: Result) => number),
  reading: Reading,
  options: CompileOptions = {},
): { readonly exact: boolean; readonly a: () => Heard[]; readonly b: () => Heard[] } | null {
  const ra = typeof a === 'string' ? compileSource(a, undefined, options) : a;
  const rb = typeof b === 'string' ? compileSource(b, undefined, options) : b;
  if (!ra.ok || !rb.ok) return null;
  const to = typeof until === 'number' ? until : until(ra, rb);
  const played = (r: Result) => {
    const p = plan(r, codeShifts(r), r.off);
    const events = eventsBetween(p, 0, to, true);
    // (each voice heard read as what it sounds like, not by its name or place: two voices alike are one, decision 057;
    // and, sent on a MIDI card, what MIDI out sends: its entry's output slot and channel, and a kit member's drum note,
    // its name's, which its output tells; #273)
    const route = router(r, channelTable(r));
    const sent = (e: Event) =>
      routesOf(e.midi ? route(e) : null)
        .map((x) => {
          const m = midiNote(e, x);
          return m ? `${x?.port ?? 1}:${m.channel}:${m.note}` : '-';
        })
        .join(',');
    const memo = new Map<string, ReadonlyMap<string, number>>();
    const { voice, stage } = soundOf(r);
    const outputs = new Map(r.outputs.map((o) => [o.id, o]));
    const known = new Map<string, ReturnType<typeof heardThrough>>();
    /** A voice as the notes of an output sound it, or by itself. */
    const sound = (name: string, output?: string) => {
      const o = output === undefined ? undefined : outputs.get(output);
      // (two voices multiplied, decision 156: what each sounds like, together)
      const alone = o?.ring === undefined ? voice(name) : [...(voice(name) as readonly unknown[]), voice(o.ring)];
      if (!o?.through.length) return { sound: alone, own: new Set<string>() };
      const key = `${name} ${output}`;
      return known.get(key) ?? known.set(key, heardThrough(alone, o, stage)).get(key)!;
    };
    const params = events.map((e) => eventParams(r, e, sound(e.voice, e.output).own, memo));
    return { r, events, sent: events.map(sent), sound, params, heads: ringsHeard(r, p, to, stage) };
  };
  const pa = played(ra);
  const pb = played(rb);
  // (the voices alike to the ear across both texts, numbered: each the first sound it is alike to)
  const sounds: unknown[] = [];
  const classOf = new Map<string, number>();
  const voiceOf = (p: typeof pa, side: string) => (voice: string, output?: string) => {
    const made = p.r.outputs.find((o) => o.id === output);
    const key = `${side}${voice}${made && (made.through.length || made.ring !== undefined) ? ` ${output}` : ''}`;
    let k = classOf.get(key);
    if (k === undefined) {
      const s = p.sound(voice, output).sound;
      k = sounds.findIndex((t) => alike(t, s));
      if (k < 0) k = sounds.push(s) - 1;
      classOf.set(key, k);
    }
    return k;
  };
  // (first the exact pass, as the snapshot reads numbers: most rewrites play the same numbers, and it is quick)
  const exact = (p: typeof pa, side: string) => {
    const voice = voiceOf(p, side);
    const heads = reading === 'note' ? [] : p.heads.map((h) => `head ${JSON.stringify([h.gains, h.heard(voice)], nine)}`);
    return [
      ...p.events.map((e, i) => {
        const v = `${voice(e.voice, e.output)} ${p.sent[i]}`;
        const n = `${v} ${e.at.toFixed(5)} ${e.dur.toFixed(5)} ${e.freq.toFixed(3)}`;
        return reading === 'note' ? n : `${n} ${e.gains.map((g) => g.toFixed(5)).join(',')} ${JSON.stringify([e.bends, e.levels, p.params[i], e.env ?? null], nine)}`;
      }),
      ...heads,
    ]
      .sort()
      .join('\n');
  };
  // (an onset within a threshold of where the listening stops is in one text and past it in the other: neither is heard)
  const within = (h: Heard) => h.at < to - HEARD.seconds;
  return {
    exact: exact(pa, 'a') === exact(pb, 'b'),
    a: () => [...heard(pa, voiceOf(pa, 'a'), reading), ...headsHeard(pa.heads, voiceOf(pa, 'a'), to, reading)].filter(within).sort((x, y) => x.at - y.at),
    b: () => [...heard(pb, voiceOf(pb, 'b'), reading), ...headsHeard(pb.heads, voiceOf(pb, 'b'), to, reading)].filter(within).sort((x, y) => x.at - y.at),
  };
}

/**
 * A ring as S1 hears it (#1242, decision 149), a tape's head or a resonator no note strikes: what it plays is no event, so it
 * is heard as a sound held from the start, at its gains, by what it is: a head by its tape (its length, erase, tone, drive,
 * hiss, print-through, dropouts, strip and speed) and where it sits and wanders, a resonator by its sound; by what plays
 * into the mix the one records and the other is driven by, each sound as it goes there (`wayOf`); and by its own way on.
 * No name enters it, so a tape, a head or a mix renamed sounds as it did; one that gives nothing (off, or at no gain) isn't
 * heard.
 */
interface HeadHeard {
  readonly name: string;
  readonly gains: readonly [number, number];
  readonly heard: (voice: (name: string) => number) => unknown;
}

/** A sound's way out by what is done to it: the instruments it plays through, the innermost first, and the levels it enters the places among them at. */
function wayOf(r: Result, x: Output | Ring, stage: (name: string) => unknown): unknown {
  const stages = [...x.through].reverse().flatMap((n) => {
    const s = stage(n);
    return s === null ? [] : [s];
  });
  return [stages, (x.places ?? []).map((p) => p.gains)];
}

/** A piece's rings as S1 hears them, to `to` seconds (`HeadHeard`): those that reach a card or a mix read by name. */
function ringsHeard(r: Result, p: ReturnType<typeof plan>, to: number, stage: (name: string) => unknown): HeadHeard[] {
  const readers = readersOf(r, r.off);
  if (!readers.mixes.size) return [];
  const speeds = new Map(tapeSpeeds(p, 0, to).map((s) => [s.tape, s.points.map((x) => [x.at, x.speed])]));
  const on = (x: Output | Ring) => !x.through.some((n) => r.off.has(cellId(n)));
  const rings = r.rings.filter((x) => on(x) && !r.off.has(cellId(x.cell)) && (!x.tape || readers.tapes.some((t) => t.name === x.tape)));
  /** What plays into a mix read by name: a sound tape comes round to itself, so no further than `depth` of them. */
  const into = (mix: string, voice: (name: string) => number, depth: number): unknown =>
    [...r.outputs.filter((o) => outputPlays(r, o, r.off)), ...rings]
      .flatMap((x) =>
        readIn(x, readers)
          .filter((m) => m.mix === mix)
          .map((m) => JSON.stringify([['voice' in x ? voice(x.voice) : source(x, voice, depth + 1), wayOf(r, x, stage), m.after ?? 0, m.gains]], nine)),
      )
      .sort();
  const source = (x: Ring, voice: (name: string) => number, depth: number): unknown => {
    if (depth > 3) return 'round';
    const c = r.cells.get(x.cell)!;
    const moved = [stage(x.cell), x.levels.map((l) => stage(l.cell) ?? p.seriesOf(l.cell, l.pick, l.shift).events.map((e) => [e.step, e.value]))];
    const t = readers.tapes.find((y) => y.name === x.tape);
    if (!t) return [voice(x.cell), moved, typeof c.params.excite === 'string' ? into(c.params.excite, voice, depth) : null];
    const h = t.heads.find((y) => y.head === x.cell)!;
    return [
      [t.length, t.erase, t.tone, t.drive, t.hiss, t.print, t.printgap, t.dropout, t.strip ?? null],
      into(t.source, voice, depth),
      speeds.get(t.name) ?? null,
      [h.at, h.start ?? null, h.wander, h.wanderhz],
      moved,
    ];
  };
  // (what a compressor listens to is heard in what it does: by what plays into it, and the line it moves)
  const keys = [...readers.keys].map(([mix, key]): HeadHeard => ({ name: mix, gains: [1, 1], heard: (voice) => ['key', stage(mix), into(key, voice, 0)] }));
  const ringing = rings.map((x): HeadHeard => {
    const card = returnGains(x, r.off);
    const reads = readIn(x, readers);
    const gains = card.some((g) => g !== 0) ? card : (reads[0]?.gains ?? [0, 0]);
    return { name: x.cell, gains, heard: (voice) => [source(x, voice, 0), wayOf(r, x, stage), card] };
  });
  return [...ringing, ...keys];
}

/** Read heads as events S1 matches (`HeadHeard`): each held from 0 to `to`, of no pitch, its voice the class of what it plays back; none to S2, which hears notes. */
function headsHeard(heads: readonly HeadHeard[], voice: (name: string) => number, to: number, reading: Reading): Heard[] {
  if (reading === 'note') return [];
  return heads
    .map((h) => ({ voice: -1, name: h.name, at: 0, dur: to, freq: null, gains: h.gains, rest: h.heard(voice), sent: '' }))
    .filter((h) => h.gains.some((g) => Math.abs(g) >= HEARD.silent));
}

/** Do two texts compile and play the same events to the ear, read as `reading` says, from 0 to `until` seconds? Their `from` lines read through `options`. */
function sameEvents(a: string | Result, b: string | Result, until: number | ((ra: Result, rb: Result) => number), reading: Reading, options: CompileOptions = {}): boolean {
  try {
    const both = hearBoth(a, b, until, reading, options);
    if (!both) return false;
    if (both.exact) return true;
    const [ha, hb] = [both.a(), both.b()];
    return ha.length === hb.length && unmatched(ha, hb, reading).a.length === 0;
  } catch {
    return false;
  }
}

/** A text's events as heard: each read as `reading` says, those alike in all but their channel summed, the silent left out. */
function heard(
  p: { r: Result; events: readonly Event[]; sent: readonly string[]; params: readonly (Event['params'] | null)[] },
  voice: (name: string, output?: string) => number,
  reading: Reading,
): Heard[] {
  const out: Heard[] = [];
  const sorted = p.events.map((e, i) => ({ e, sent: p.sent[i]!, params: p.params[i] ?? null })).sort((x, y) => x.e.at - y.e.at);
  for (const { e, sent, params } of sorted) {
    const noise = NOISES.has(String(p.r.cells.get(e.voice)?.params.s));
    const h: Heard = {
      voice: voice(e.voice, e.output),
      name: e.voice,
      at: e.at,
      dur: e.dur,
      freq: noise ? null : e.freq,
      gains: reading === 'note' ? [0, 0] : e.gains,
      rest: reading === 'note' ? null : [noise ? [] : e.bends, e.levels, params, e.env ?? null],
      sent,
    };
    // (an event alike to one already heard, but for its channels, sounds with it: their levels add)
    let j = out.length - 1;
    while (j >= 0 && h.at - out[j]!.at <= HEARD.seconds && !sameBut(out[j]!, h)) j--;
    if (j >= 0 && h.at - out[j]!.at <= HEARD.seconds) {
      const g = out[j]!.gains;
      out[j] = { ...out[j]!, gains: [g[0] + h.gains[0], g[1] + h.gains[1]] };
    } else out.push(h);
  }
  // (what sounds nowhere and is sent nowhere isn't heard)
  return reading === 'note' ? out : out.filter((h) => h.sent !== '' || h.gains.some((g) => Math.abs(g) >= HEARD.silent));
}

/** Two events alike to the ear in all but their levels. */
const sameBut = (x: Heard, y: Heard) =>
  x.voice === y.voice &&
  x.sent === y.sent &&
  Math.abs(x.at - y.at) <= HEARD.seconds &&
  Math.abs(x.at + x.dur - (y.at + y.dur)) <= HEARD.seconds &&
  (x.freq === null ? y.freq === null : y.freq !== null && samePitch(x.freq, y.freq)) &&
  alike(x.rest, y.rest);

/**
 * The events of each list with none of their own in the other, alike to the ear: each event of `a` takes the first in time
 * of `b` alike to it and not yet taken; what is left on either side, by index. Two lists are alike when both are empty.
 */
function unmatched(a: readonly Heard[], b: readonly Heard[], reading: Reading): { readonly a: number[]; readonly b: number[] } {
  const taken = new Uint8Array(b.length);
  const lost: number[] = [];
  let from = 0;
  a.forEach((x, i) => {
    while (from < b.length && b[from]!.at < x.at - HEARD.seconds) from++;
    let found = -1;
    for (let j = from; j < b.length && b[j]!.at <= x.at + HEARD.seconds; j++)
      if (!taken[j] && sameBut(x, b[j]!) && (reading === 'note' || (sameLevel(x.gains[0], b[j]!.gains[0]) && sameLevel(x.gains[1], b[j]!.gains[1])))) {
        found = j;
        break;
      }
    if (found < 0) lost.push(i);
    else taken[found] = 1;
  });
  return { a: lost, b: [...taken.keys()].filter((j) => !taken[j]) };
}

/** Does the whole piece play the same notes (voice, onset, length, pitch, level per channel, bends, volumes, moving parameters, envelope) in both, for its first minute? */
export function samePiece(a: string, b: string, until = SAMENESS_SECONDS): boolean {
  return sameEvents(a, b, until, 'whole');
}

/**
 * The longest a piece is compared over to its end, in seconds: twenty minutes, past every example that ends (BWV 847 is
 * 189 s), short of a day-long piece (law=fiveto12), which is compared over its first twenty minutes.
 */
export const WHOLE_PIECE_LIMIT = 1200;

/**
 * Where two pieces are compared to (#180): the later of their ends, each piece's end where it ends (laps=) and its first
 * minute where it goes on (`SAMENESS_SECONDS`), at most `WHOLE_PIECE_LIMIT`.
 */
export function wholeWindow(a: Result, b: Result): number {
  const end = (r: Result) => pieceTime(r).ends ?? SAMENESS_SECONDS;
  return Math.min(WHOLE_PIECE_LIMIT, Math.max(end(a), end(b)));
}

/**
 * S1, **sounds identical** (#180; the owner: the snapshot's `notes` and `events` hashes agree): every event alike, its
 * voice, onset, length, pitch, gains, bends, levels, moving parameters and envelope, over the whole piece (`wholeWindow`),
 * or to `until` seconds. A text's `from` lines (decision 054) read through `options`.
 */
export function soundsIdentical(a: string, b: string, until?: number, options?: CompileOptions): boolean {
  return sameEvents(a, b, until ?? wholeWindow, 'whole', options);
}

/** S1 over two pieces compiled: a piece with its numbers moved (`movesOf`, #1081) against the text compiled with the value written. */
export function resultsSoundIdentical(a: Result, b: Result, until?: number): boolean {
  return sameEvents(a, b, until ?? wholeWindow, 'whole');
}

/** S2, **plays the same notes** (#180): every event's voice, onset, length and pitch alike, its gains and the rest free, over the whole piece or to `until`. */
export function playsSameNotes(a: string, b: string, until?: number, options?: CompileOptions): boolean {
  return sameEvents(a, b, until ?? wholeWindow, 'note', options);
}

/** A note of a residual: its voice's name in its own text, where it starts and how long it lasts (seconds), its pitch in Hz (null for a noise). */
export interface ResidualNote {
  readonly voice: string;
  readonly at: number;
  readonly dur: number;
  readonly freq: number | null;
}

/**
 * The notes one text plays and the other doesn't (#967): `missing`, what `heard` plays that `model` doesn't, and `extra`,
 * what `model` plays that `heard` doesn't, each in time order. A note is read as S2 reads it (its voice by its sound,
 * decision 057; its onset, length and pitch within decision 070's thresholds), and the two are matched by S2's own
 * matcher, so the residual is empty exactly where `playsSameNotes` holds. Notes alike in all but their channels count once,
 * as S2 hears them. Over the whole piece (`wholeWindow`), or to `until` seconds; `from` lines read through `options`.
 * Throws where either text doesn't compile.
 */
export function residual(heard: string, model: string, until?: number, options?: CompileOptions): { readonly missing: ResidualNote[]; readonly extra: ResidualNote[] } {
  const both = hearBoth(heard, model, until ?? wholeWindow, 'note', options);
  if (!both) throw new Error('residual: both texts must compile');
  if (both.exact) return { missing: [], extra: [] };
  const [ha, hb] = [both.a(), both.b()];
  const lost = unmatched(ha, hb, 'note');
  const note = (h: Heard): ResidualNote => ({ voice: h.name, at: h.at, dur: h.dur, freq: h.freq });
  return { missing: lost.a.map((i) => note(ha[i]!)), extra: lost.b.map((j) => note(hb[j]!)) };
}

/** An event of S1's residual: a note of the residual, and what else S1 hears of it: its level per channel, and its bends, levels, moving parameters and envelope. */
export interface ResidualEvent extends ResidualNote {
  readonly gains: readonly [number, number];
  readonly rest: unknown;
}

/**
 * S1's remainder (#985): `missing`, the events `heard` plays that `model` doesn't, and `extra`, those `model` plays that
 * `heard` doesn't, each in time order. Each event is read as S1 reads it (voice by its sound, onset, length, pitch, levels
 * per channel within decision 070's thresholds, bends, volumes, moving parameters, envelope; a noise by its colour and
 * level; events alike but for their channels summed, the silent left out) and matched by S1's own matcher. So it is empty
 * exactly where `soundsIdentical` holds (law L25): a note heard otherwise is one missing and one extra. Over the whole
 * piece (`wholeWindow`), or to `until` seconds; `from` lines read through `options`. Throws where either text doesn't
 * compile.
 */
export function soundResidual(heard: string, model: string, until?: number, options?: CompileOptions): { readonly missing: ResidualEvent[]; readonly extra: ResidualEvent[] } {
  const both = hearBoth(heard, model, until ?? wholeWindow, 'whole', options);
  if (!both) throw new Error('soundResidual: both texts must compile');
  if (both.exact) return { missing: [], extra: [] };
  const [ha, hb] = [both.a(), both.b()];
  const lost = unmatched(ha, hb, 'whole');
  const event = (h: Heard): ResidualEvent => ({ voice: h.name, at: h.at, dur: h.dur, freq: h.freq, gains: h.gains, rest: h.rest });
  return { missing: lost.a.map((i) => event(ha[i]!)), extra: lost.b.map((j) => event(hb[j]!)) };
}

/** A step of S3's residual: the cell it is in, and the step as S3 reads it (`place:length:value:table`). */
export interface ResidualStep {
  readonly cell: string;
  readonly step: string;
}

/**
 * S3's remainder (#985): for each named cell, the steps `heard` writes that `model` doesn't (`missing`) and those `model`
 * writes that `heard` doesn't (`extra`). A step is read as S3 reads it (its place, its length, its value moved, the table
 * it reads), and the two lists are matched in order: each step of `heard` takes the next of `model` alike to it, so a step
 * moved in the order counts, as S3 counts it. So it is empty exactly where `sameNotes` holds (law L26). A name a text
 * doesn't define has no steps in it. `from` lines read through `options`. Throws where either text doesn't compile.
 */
export function stepsResidual(
  heard: string,
  model: string,
  names: readonly string[],
  options: CompileOptions = {},
): { readonly missing: ResidualStep[]; readonly extra: ResidualStep[] } {
  const ra = compileSource(heard, undefined, options);
  const rb = compileSource(model, undefined, options);
  if (!ra.ok || !rb.ok) throw new Error('stepsResidual: both texts must compile');
  const steps = (r: Result, n: string) => (r.cells.has(n) ? stepsOf(r, n) : []);
  const missing: ResidualStep[] = [];
  const extra: ResidualStep[] = [];
  for (const cell of names) {
    const [a, b] = [steps(ra, cell), steps(rb, cell)];
    const taken = new Uint8Array(b.length);
    let from = 0;
    for (const step of a) {
      const j = b.indexOf(step, from);
      if (j < 0) missing.push({ cell, step });
      else {
        taken[j] = 1;
        from = j + 1;
      }
    }
    b.forEach((step, j) => taken[j] || extra.push({ cell, step }));
  }
  return { missing, extra };
}
