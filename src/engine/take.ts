/**
 * A take written (decision 126, #1078): a control's moves, made while the piece plays, kept in its text as the line law
 * L27 names (decision 122 §4). A played `free()` becomes its range moved by a held line, `lpf=200..5000 * &vLpfTake`,
 * and a knob (decision 123) is given that line by reference, `from synth(cutoff=&bassCutoffTake)`. The line holds each
 * move's value on the piece's grid, `TAKE_GRID` steps to a whole note (`step=64n`), its equal neighbours merged (`.42@12`), so
 * a performance whose moves fall on the grid is, played back, the performance itself; off it, the error is at most one
 * grid step's motion.
 */
import { compileSource } from './compile';
import { clocking } from './clocking';
import { freeList } from './held';
import { knobsOf, withFromArgs } from './instrument';
import { pieceTime } from './duration';
import { codeShifts, type CompileOptions, type CompileResult } from './program';
import { createRenderer } from './render';

/** Steps of a take's line to a whole note: 64 to a bar of 4/4 (`step=64n`). */
export const TAKE_GRID = 64;
/** Steps a second of a take's line in a piece with no meter: 64 to a bar of 4/4 at 120 bpm. */
export const TAKE_GRID_RATE = 32;

/** A control moved: it holds `value` from `at` seconds of the piece on, in the control's own units. */
export interface TakeMove {
  readonly at: number;
  readonly value: number;
}

export interface Takes {
  /** A played `free()`'s moves, by its place among the code's free()s (`controlsOf`, `set`'s `free`). */
  readonly frees?: ReadonlyMap<number, readonly TakeMove[]>;
  /** A knob's moves, by the cell that holds it (`knobsOf`'s `cell`, `knob`'s `cell`). */
  readonly knobs?: ReadonlyMap<string, readonly TakeMove[]>;
}

export interface TakeOptions {
  /** Seconds the performance lasted: the line holds the last move to here at least (its last move's time where left out). */
  readonly seconds?: number;
  /** How the source compiles (its `from` lines' fragments). */
  readonly compile?: CompileOptions;
}

export interface TakeWritten {
  readonly text: string;
  /** The lines written, by the cell each defines: its grid and its values. */
  readonly lines: ReadonlyMap<string, { readonly step: string; readonly values: readonly number[] }>;
  /** What couldn't be written, and why. */
  readonly problems: readonly string[];
}

const num = (x: number) => String(+x.toPrecision(6));
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The value in force at a time: the last move at or before it, else the value it started from. */
const valueAt = (moves: readonly TakeMove[], t: number, from: number) => {
  let v = from;
  for (const m of moves) if (m.at <= t + 1e-9) v = m.value;
  return v;
};

/** A line's braid: each value held for its run of grid steps, equal neighbours merged (`v@k`). */
function braidOf(values: readonly number[]): string {
  const out: string[] = [];
  for (let i = 0; i < values.length;) {
    let j = i;
    while (j + 1 < values.length && values[j + 1] === values[i]) j++;
    const k = j - i + 1;
    out.push(k === 1 ? num(values[i]!) : `${num(values[i]!)}@${k}`);
    i = j + 1;
  }
  return out.join(' ');
}

/**
 * The text with each control's take written (decision 126). The grid is the piece's own, read from a line written on
 * it: a swing, a tempo moved or a motor place its steps as they place any `64n`. Its length runs to the later of the
 * performance's end and the piece's (where the piece ends), the last value held there; a loop comes round with it.
 */
export function withTake(source: string, result: CompileResult, takes: Takes, options: TakeOptions = {}): TakeWritten {
  const problems: string[] = [];
  const lines = new Map<string, { step: string; values: number[] }>();
  const names = new Set(result.cells.keys());
  const fresh = (base: string) => {
    let name = base;
    for (let i = 2; names.has(name); i++) name = `${base}${i}`;
    names.add(name);
    return name;
  };
  // (the grid, as the piece places it: a probe line on 64n, its clock's map)
  const probe = fresh('takeGrid');
  const probed = compileSource(`${source}\n&${probe} hold step=${TAKE_GRID}n 0`, undefined, options.compile);
  const clock = probed.cells.get(probe)?.clock;
  let at: (k: number) => number = (k) => k / TAKE_GRID_RATE;
  let step = String(TAKE_GRID_RATE);
  let stepAt: (t: number) => number = (t) => t * TAKE_GRID_RATE;
  if (clock)
    try {
      const map = clocking(probed, codeShifts(probed)).map(clock);
      if (Number.isFinite(map.q(1)) && map.q(1) > 0) {
        at = (k) => map.q(k);
        stepAt = (t) => map.stepAt(t);
        step = `${TAKE_GRID}n`;
      }
    } catch {
      // (no meter for a 64n to lean on: the grid is in seconds)
    }
  const moved = [...(takes.frees?.values() ?? []), ...(takes.knobs?.values() ?? [])].flat();
  const last = Math.max(options.seconds ?? 0, ...moved.map((m) => m.at));
  const ends = pieceTime(result).ends;
  const until = Math.max(last, ends !== null && Number.isFinite(ends) ? ends : 0);
  // (steps to cover it, at least one past the last move: whole notes of them on the piece's grid)
  const steps = Math.max(1, Math.ceil(stepAt(until) - 1e-9) + 1);
  const count = step === `${TAKE_GRID}n` ? Math.ceil(steps / TAKE_GRID) * TAKE_GRID : steps;
  const valuesOf = (moves: readonly TakeMove[], from: number) => {
    const sorted = [...moves].sort((a, b) => a.at - b.at);
    return Array.from({ length: count }, (_, k) => valueAt(sorted, at(k), from));
  };

  const edits: { line: number; col: number; len: number; text: string; after: string }[] = [];
  // the played free()s: `lpf=free(800, 200..5000)` → `lpf=200..5000 * &vLpfTake`, its line the shares of the range
  if (takes.frees?.size) {
    const frees = freeList(result);
    const live = new Set(createRenderer(result, codeShifts(result)).live);
    for (const [i, moves] of takes.frees) {
      const f = frees[i];
      if (!f) {
        problems.push(`free() #${i}: there is no such free()`);
        continue;
      }
      if (!live.has(i) || f.key !== 'param' || !f.param) {
        problems.push(`free() #${i} (line ${f.span.line}): its take isn't written yet: only a free() a renderer moves live (a filter's, a send) is (decision 126)`);
        continue;
      }
      const owner = [...result.cells.values()].find((c) => c.frees.includes(f));
      const name = fresh(`${owner?.name ?? 'take'}${cap(f.param)}Take`);
      const span = f.hi - f.lo;
      const values = valuesOf(moves, f.value).map((v) => Math.min(1, Math.max(0, (v - f.lo) / span)));
      lines.set(name, { step, values });
      edits.push({ line: f.span.line, col: f.span.col, len: f.span.len, text: `${num(f.lo)}..${num(f.hi)} * &${name}`, after: `&${name} hold step=${step} ${braidOf(values)}` });
    }
  }
  // the knobs: `from synth(cutoff=.42)` → `from synth(cutoff=&bassCutoffTake)`, its line the knob's own numbers
  const byLine = new Map<number, { id: string; args: [string, string][]; after: string[] }>();
  if (takes.knobs?.size) {
    const knobs = knobsOf(result);
    for (const [cell, moves] of takes.knobs) {
      const k = knobs.find((x) => x.cell === cell);
      if (!k) {
        problems.push(`${cell}: no knob of the piece is held there`);
        continue;
      }
      const t = result.takes![k.take]!;
      const name = fresh(`${k.address.split('.')[0]}${cap(k.name)}Take`);
      const values = valuesOf(moves, k.value);
      lines.set(name, { step, values });
      const entry = byLine.get(t.span.line) ?? { id: t.id, args: [], after: [] };
      entry.args.push([k.name, `&${name}`]);
      entry.after.push(`&${name} hold step=${step} ${braidOf(values)}`);
      byLine.set(t.span.line, entry);
    }
  }

  const text = source.split('\n');
  const added = new Map<number, string[]>();
  // (each span rewritten from the end of its line backwards, so the earlier ones stay where they are)
  for (const e of [...edits].sort((a, b) => a.line - b.line || b.col - a.col)) {
    const l = text[e.line - 1]!;
    text[e.line - 1] = l.slice(0, e.col - 1) + e.text + l.slice(e.col - 1 + e.len);
    added.set(e.line, [...(added.get(e.line) ?? []), e.after]);
  }
  for (const [line, { id, args, after }] of byLine) {
    text[line - 1] = withFromArgs(text[line - 1]!, id, args);
    added.set(line, [...(added.get(line) ?? []), ...after]);
  }
  const out: string[] = [];
  text.forEach((l, i) => out.push(l, ...(added.get(i + 1) ?? [])));
  return { text: out.join('\n'), lines, problems };
}
