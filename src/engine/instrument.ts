/**
 * The instrument interface (decision 123, #1076): what a frontend reads of an instrument fragment, and of the copies a
 * piece takes, without parsing either.
 *
 * - **Its reference** (`instrumentOf`): the note each of its voices plays for 0, its `loop=` (a recording's, the pitch
 *   it plays at). A piece plays an absolute part on it by the head's `loop=` (`&bass loop=C4 from tb303`), which the
 *   instrument's register then no longer moves.
 * - **Its range**, where it sounds good: `range=E1..G3` on its head, for a frontend choosing a part's octave. No sound.
 * - **Its panel**: its signature's optional parameters with a number for their default, each a knob, live where it
 *   multiplies a moving filter or send (a renderer's `knob`), else read as the piece is built (a load moves it).
 * - **Its engine** (decision 131): a patch is a fragment that takes another, an engine, with its settings, and its own
 *   signature is its panel; `engine` names the fragment it takes.
 * - **A piece's knobs** (`knobsOf`): each copy's, addressed `copy.param` (`bass.cutoff`); Keep writes the value a host
 *   holds into the `from` line's arguments (`withKnobs`), so the text stays the truth.
 */
import { LIVE_KNOBS } from './attributes';
import { compileSource } from './compile';
import type { Expr } from './ast';
import { asWritten, cellsIn } from './knobs';
import { knobNumber } from './render';
import { noteOf } from './midi';
import { noteFrequency, type CompileOptions, type CompileResult } from './program';
import { bodyOf, signatureOf } from './use';
import { splitComment, withFromArgs } from './edit';
import { readFrom } from './parser/use';

/** The note a voice plays for 0: in Hz, and as the MIDI note nearest it with the cents it is above it, and its name. */
export interface InstrumentReference {
  readonly voice: string;
  readonly hz: number;
  readonly midi: number;
  readonly cents: number;
  readonly note: string;
}

/** A knob: a parameter of one number, its value, and whether a renderer moves it live (and if not, why not). */
export interface Knob {
  readonly name: string;
  readonly value: number;
  readonly live: boolean;
  readonly why?: string;
}

export interface Instrument {
  /** Its heads (a template's signature), or the voices it defines (a collection). */
  readonly heads: readonly string[];
  /** The note its 0 plays, voice by voice: a head's own, or each voice a head mixes. */
  readonly references: readonly InstrumentReference[];
  /** Where it sounds good (`range=` on a head), as MIDI notes, low and high; null where it says nothing. */
  readonly range: { readonly lo: number; readonly hi: number } | null;
  /** Its knobs, in its signature's order. */
  readonly panel: readonly Knob[];
  /** What it says wrong: a `range=` that isn't two notes, low to high. */
  readonly problems: readonly string[];
  /**
   * The engine a patch takes (decision 131): the fragment its first head is a copy of (`&bass s=square from synth_bass(…)`
   * gives `synth_bass`), so a frontend can list patches by engine; null for an engine, whose head it writes itself.
   */
  readonly engine: string | null;
}

/**
 * The fragment a text's head is a copy of: its `from` line that takes it, its id (decision 131); else, for a head that sums
 * copies of its own, the one id all its `from` lines take; null where it takes none, or several.
 */
function engineOf(text: string, head: string): string | null {
  const ids = new Set<string>();
  for (const raw of text.split('\n')) {
    const form = readFrom(splitComment(raw)[0].trim());
    if (form?.kind !== 'use') continue;
    if (form.names?.includes(`&${head}`)) return form.id;
    ids.add(form.id);
  }
  return ids.size === 1 ? [...ids][0]! : null;
}

const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const nameOf = (midi: number) => `${NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;

/**
 * Whether a renderer moves a knob's cell live (decisions 123, 156), and if not, why not: every place it reaches, through
 * sums, curves and other cells of numbers alone, has to be one a renderer moves.
 */
export function knobLive(result: CompileResult, cell: string): { live: boolean; why?: string } {
  const not = (why: string) => ({ live: false, why });
  const w = knobNumber(result, cell);
  if (w === null) return not('it is no single number');
  let moves = false;
  for (const c of result.cells.values())
    for (const [k, pc] of Object.entries(c.paramCells ?? {})) {
      const mine = pc.factors.filter((f) => reads(result, f, cell));
      if (!mine.length) continue;
      const envelope = c.map?.kind === 'adsr';
      if (!envelope && !LIVE_KNOBS.has(k)) return not(`it moves ${k}=, which is read as the piece is built: a load moves it`);
      const beside = (envelope ? pc.factors : mine).find((f) => asWritten(result, f) === null);
      if (beside) return not(`it moves ${k}= together with a line that moves (&${beside}), not as a number of its own: a load moves it`);
      if (envelope && inSum(result, c.name)) return not(`it moves ${k}= of &${c.name}, an envelope read in a sum: a load moves it`);
      moves = true;
    }
  // (its levels: where it multiplies what a mix plays)
  const levels = [...result.cells.values()].filter((c) => c.mix && c.mix.some((b) => b.dials?.includes(cell)));
  const added = [...result.cells.values()].some((c) => c.mix && c.units.some(({ atom }) => atom.kind === 'mix' && atom.exprs.some((e) => addedIn(e, cell))));
  if (added) return not('it is semitones added to the notes a mix plays, read as the piece is built: a load moves it');
  if (levels.length) {
    if (w === 0) return not('it is a level written 0, which plays nothing to turn up: written a little above (.001), a renderer turns it');
    if (result.outputs.some((o) => o.fixed?.includes(cell))) return not('it is a level past a mix read by its name, or other on each way the sound goes: a load moves it');
    if (!result.outputs.some((o) => o.dials?.some((d) => d.includes(cell)))) return not('it is the level of something no card plays');
    moves = true;
  }
  return moves ? { live: true } : not('it reaches no parameter a renderer moves and no level: it is read as the piece is built, and a load moves it');
}
/** Does a cell read another, through the cells it is made of? */
const reads = (result: CompileResult, name: string, cell: string, depth = 0): boolean => {
  if (name === cell) return true;
  const c = result.cells.get(name);
  return !!c && depth <= 16 && c.units.flatMap(({ atom }) => cellsIn(atom)).some((n) => reads(result, n, cell, depth + 1));
};
/** Is a cell a term of a sum in a product, semitones? */
const addedIn = (e: Expr, cell: string): boolean =>
  e.k === 'sum' ? e.items.some((it) => (it.e.k === 'ref' ? it.e.ref.name === cell : addedIn(it.e, cell))) : e.k === 'prod' && e.factors.some((f) => addedIn(f, cell));
/** Is an envelope a term of a sum of values, whose notes' tracks are points? */
const inSum = (result: CompileResult, envelope: string): boolean => [...result.cells.values()].some((c) => c.sum?.terms.some((t) => t.factors.some((f) => f.cell === envelope)));

/** An instrument fragment's reference, range and panel (decision 123), read from its text. */
export function instrumentOf(text: string, options: CompileOptions = {}): Instrument {
  const signature = signatureOf(text);
  const body = bodyOf(text);
  const r = compileSource(body, undefined, options);
  const voices = [...r.cells.values()].filter((c) => c.voice);
  const heads = signature ? signature.names.map((n) => n.replace(/^&/, '')) : voices.map((c) => c.name);
  const refOf = (name: string, semis = 0): InstrumentReference => {
    const hz = r.cells.get(name)!.freq * 2 ** (semis / 12);
    const { note, cents } = noteOf(hz);
    return { voice: name, hz, midi: note, cents, note: nameOf(note) };
  };
  // (each voice a head mixes, through its mixes, with the semitones its mix moves it by)
  const mixed = (name: string, semis: number, depth = 0): InstrumentReference[] => {
    const c = r.cells.get(name);
    if (!c || depth > 16) return [];
    if (c.voice || !c.mix) return c.voice ? [refOf(name, semis)] : [];
    const parts = c.mix.flatMap((b) => mixed(b.voice.name, semis + b.offset, depth + 1));
    // (a head with a loop= of its own is its first voice's reference, every voice moved alike: decision 123 item 4)
    const first = parts[0];
    const moved = c.clock === name && first ? 12 * Math.log2(c.freq / first.hz) : 0;
    return moved ? parts.map((x) => refOf(x.voice, Math.log2(x.hz / r.cells.get(x.voice)!.freq) * 12 + moved)) : parts;
  };
  // (a head that is a voice is its own reference; one that mixes voices, each of them, its first first; a text whose
  // heads mix nothing, each voice)
  const references = heads.flatMap((h) => {
    const c = r.cells.get(h);
    if (c?.voice) return [refOf(h)];
    const got = c?.mix ? mixed(h, 0) : [];
    return got.length ? got : voices.map((v) => refOf(v.name));
  });
  const problems: string[] = [];
  let range: Instrument['range'] = null;
  for (const h of heads) {
    const said = r.cells.get(h)?.params.range;
    if (typeof said !== 'string') continue;
    const m = /^(.+)\.\.(.+)$/.exec(said);
    const [lo, hi] = m ? [noteFrequency(m[1]!), noteFrequency(m[2]!)] : [null, null];
    if (lo === null || hi === null || lo > hi) problems.push(`&${h}'s range=${said} is not two notes, low to high (range=E1..G3)`);
    else range = { lo: noteOf(lo).note, hi: noteOf(hi).note };
  }
  const panel = (signature?.optional ?? []).flatMap((o): Knob[] => {
    const name = o.replace(/^&/, '');
    const value = knobNumber(r, name);
    return value === null ? [] : [{ name, value, ...knobLive(r, name) }];
  });
  return { heads, references, range, panel, problems, engine: heads[0] && signature ? engineOf(body, heads[0]) : null };
}

/** A knob of a piece: a copy's parameter, its address `copy.param`, the cell that holds it, and the take it is on. */
export interface PieceKnob extends Knob {
  readonly address: string;
  readonly cell: string;
  /** The take's place among the piece's `takes`. */
  readonly take: number;
}

/** Every knob of a compiled piece's copies (decision 123), take by take, in each one's order. */
export function knobsOf(result: CompileResult): PieceKnob[] {
  return (result.takes ?? []).flatMap((t, take) => {
    const head = (t.names?.[0] ?? t.gave[0] ?? '').replace(/^&/, '');
    return Object.entries(t.knobs ?? {}).flatMap(([name, cell]): PieceKnob[] => {
      const value = knobNumber(result, cell);
      return value === null ? [] : [{ address: `${head}.${name}`, cell, take, name, value, ...knobLive(result, cell) }];
    });
  });
}

/** A number as an argument writes it: no more than four places, no trailing zeros. */
const written = (v: number) => String(+v.toFixed(4));

/**
 * The text with the knobs a host holds written in (Keep): each into its `from` line's arguments, `from bass(cutoff=.42)`,
 * the argument replaced where the line gives it, else added. `held` is by the knob's cell (a renderer's `turned()`).
 */
export function withKnobs(source: string, result: CompileResult, held: ReadonlyMap<string, number>): string {
  const lines = source.split('\n');
  const byLine = new Map<number, { id: string; args: [string, number][] }>();
  for (const k of knobsOf(result)) {
    if (!held.has(k.cell)) continue;
    const t = result.takes![k.take]!;
    const at = byLine.get(t.span.line) ?? { id: t.id, args: [] };
    at.args.push([k.name, held.get(k.cell)!]);
    byLine.set(t.span.line, at);
  }
  for (const [line, { id, args }] of byLine) {
    const text = lines[line - 1];
    if (text !== undefined)
      lines[line - 1] = withFromArgs(
        text,
        id,
        args.map(([name, value]) => [name, written(value)]),
      );
  }
  return lines.join('\n');
}

export { withFromArgs } from './edit';
