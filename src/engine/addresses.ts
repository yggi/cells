/**
 * The controls a frontend binds (#1077): each free() of a piece with a stable address, its words, its range and how a
 * knob runs over it. A controller's binding (MIDI learn, webmidi's named controls, a panel) keeps the address; cells
 * hears no MIDI (decision 039). An address is the free()'s cell and what it sets (`bar/step`, `fx/param:lpf`, a second
 * of the same in one cell `mix/gain#1`): an edit elsewhere in the text moves none, where its place in reading order
 * (`Held`'s key) moves with every free() written above it.
 *
 * Lifted from yggi/cell-studio src/ui/learn.ts (`freePlace`) and src/ui/free.ts (`freeLabel`, `freeStep`, `freeScale`,
 * `freeSteps`, `freeAt`, `freePosition`) @ 49713f7, so Cell studio's bindings keep their addresses and a knob its feel.
 */
import type { FreeSpec } from './ast';
import { ATTRIBUTES } from './attributes';
import { freeList } from './held';
import type { CompileResult } from './program';

/** How a control runs from lo to hi: a keypad's named choices, a frequency or a rate (each turn multiplies), a text or a braid (no knob), or evenly. */
export type ControlScale = 'choice' | 'log' | 'linear' | 'text';

export interface Control {
  /** Where it is, stable under edits elsewhere: its cell and what it sets (`fx/param:lpf`, `bar/step`, `mix/gain#1`). */
  readonly address: string;
  /** Its place among the text's free()s in reading order: what `Held`, `withHeld` and a renderer's `set` take. */
  readonly index: number;
  /** The cell it is written in. */
  readonly cell: string;
  /** What it sets, exactly and short: `lpf`, `bpm`, `level`, a line's word (`gaps`), a voicing (`invert`), `figure`, `snap` (#1282). */
  readonly key: string;
  /** Its name over a large control: the text's own, `free(…, label="inversion")` (decision 147), else what it sets ("tempo" for a rate in bpm). */
  readonly label: string;
  readonly value: number;
  readonly lo: number;
  readonly hi: number;
  /** Its written unit (bpm, hz, k), or ''. */
  readonly unit: string;
  readonly scale: ControlScale;
  /** A slider's step (whole for counts, shifts and wide ranges), and how many it takes from lo to hi. */
  readonly step: number;
  readonly steps: number;
  /** A keypad's named choices, one per whole value lo…hi. */
  readonly choices?: readonly string[];
  /** Moved while the piece plays (decision 122: a set, no compile), or read as the piece is built (a load). */
  readonly played: boolean;
  /**
   * Written in the piece's own text, where Keep writes it in place (`withHeld`); false for one written in a template the
   * piece copies, whose span is the expanded text's: Keep writes it on the copy's `from` line, as a keyword (decision 143, #1264).
   */
  readonly written: boolean;
  /** The free() itself. */
  readonly spec: FreeSpec;
}

const what = (f: FreeSpec) => (f.key === 'param' ? `param:${f.param ?? ''}` : f.key);

function keyOf(f: FreeSpec): string {
  // (a choice, a voicing: which one, #1282)
  if (f.sets !== undefined) return f.sets;
  switch (f.key) {
    case 'param':
      return f.param ?? 'value';
    case 'step':
    case 'loop':
      return f.unit === 'bpm' ? 'bpm' : f.key;
    case 'interval':
      // (a scan interval is a ratio between beats: 1 straight, 2 the triplet swing)
      return 'ratio';
    case 'gain':
      return 'level';
    default:
      return f.key;
  }
}

function labelOf(f: FreeSpec): string {
  if (f.label !== undefined) return f.label;
  if ((f.key === 'step' || f.key === 'loop') && f.unit === 'bpm') return 'tempo';
  return keyOf(f);
}

function stepOf(f: FreeSpec): number {
  return f.whole || f.key === 'shift' || f.key === 'stride' || f.key === 'tonic' || f.hi - f.lo >= 20 ? 1 : (f.hi - f.lo) / 100;
}

function scaleOf(f: FreeSpec): ControlScale {
  if (f.key === 'text' || f.key === 'braid') return 'text';
  if (f.labels) return 'choice';
  const rate = f.key === 'param' ? f.unit === 'hz' || !!(f.param && ATTRIBUTES[f.param]?.hz) : (f.key === 'step' || f.key === 'loop') && f.unit !== 'bpm';
  return rate && f.lo > 0 && f.hi / f.lo >= 8 ? 'log' : 'linear';
}

function stepsOf(f: FreeSpec, scale: ControlScale): number {
  if (scale === 'text') return 0;
  if (scale === 'choice') return Math.max(1, f.labels!.length - 1);
  if (scale === 'log') return 1000;
  return Math.max(1, Math.ceil((f.hi - f.lo) / stepOf(f) - 1e-9));
}

/** Whether the free() is written where its span says, in `source`: a free() of a fragment the piece uses isn't. */
const inText = (lines: readonly string[], f: FreeSpec) => (lines[f.span.line - 1] ?? '').slice(f.span.col - 1).startsWith('free(');

/**
 * Every free() of a compiled piece as a control, in reading order: its address, words, range, scale and whether it is
 * played. `source` is the text it was compiled from: a free() not written there (a fragment's) is `written: false`.
 */
export function controlsOf(result: CompileResult, source: string): Control[] {
  const lines = source.split('\n');
  const cellOf = new Map<FreeSpec, string>();
  for (const c of result.cells.values()) for (const f of c.frees) cellOf.set(f, c.name);
  return freeList(result).map((f, index) => {
    const cell = cellOf.get(f) ?? '';
    // (the nth of the same in its cell, counted in its cell's order, as Cell studio counts it)
    const own = result.cells.get(cell)?.frees ?? [];
    const nth = own.slice(0, own.indexOf(f)).filter((g) => what(g) === what(f)).length;
    const address = `${cell}/${what(f)}${nth ? `#${nth}` : ''}`;
    const scale = scaleOf(f);
    return {
      address,
      index,
      cell,
      key: keyOf(f),
      label: labelOf(f),
      value: f.value,
      lo: f.lo,
      hi: f.hi,
      unit: f.unit,
      scale,
      step: stepOf(f),
      steps: stepsOf(f, scale),
      ...(f.labels ? { choices: f.labels } : {}),
      played: !!f.played,
      written: inText(lines, f),
      spec: f,
    };
  });
}

/** The control at an address, as the piece is now; undefined where it has none. */
export const controlAt = (controls: readonly Control[], address: string): Control | undefined => controls.find((c) => c.address === address);

// (a value as a slider leaves it: no 0.30000000000000004)
const clean = (v: number) => Math.round(v * 1e9) / 1e9;

/** The value at a place along the control (0 its start, 1 its end): both ends exactly lo and hi, its steps between. A text's is its value. */
export function controlValue(c: Pick<Control, 'scale' | 'lo' | 'hi' | 'step' | 'value' | 'choices'>, t: number): number {
  if (c.scale === 'text') return c.value;
  const at = Math.min(1, Math.max(0, t));
  if (at <= 0) return c.lo;
  if (at >= 1) return c.hi;
  switch (c.scale) {
    case 'choice': {
      // (the range in as many equal parts as there are choices: a knob's whole turn covers each alike)
      const n = c.choices!.length;
      return clean(c.lo + Math.min(n - 1, Math.floor(at * n)) * ((c.hi - c.lo) / Math.max(1, n - 1)));
    }
    case 'log': {
      const v = c.lo * (c.hi / c.lo) ** at;
      return clean(Math.min(c.hi, Math.max(c.lo, c.lo + Math.round((v - c.lo) / c.step) * c.step)));
    }
    default:
      return clean(Math.min(c.hi, c.lo + Math.round((at * (c.hi - c.lo)) / c.step) * c.step));
  }
}

/** Where a value sits along the control (0 its start, 1 its end): `controlValue`'s inverse (a choice at the middle of its part). */
export function controlPosition(c: Pick<Control, 'scale' | 'lo' | 'hi' | 'choices'>, v: number): number {
  if (c.scale === 'text' || c.hi === c.lo) return 0;
  const at = (x: number) => Math.min(1, Math.max(0, x));
  switch (c.scale) {
    case 'choice': {
      const n = c.choices!.length;
      const i = Math.round((v - c.lo) / ((c.hi - c.lo) / Math.max(1, n - 1)));
      return at((Math.min(n - 1, Math.max(0, i)) + 0.5) / n);
    }
    case 'log':
      return at(Math.log(Math.max(c.lo, v) / c.lo) / Math.log(c.hi / c.lo));
    default:
      return at((v - c.lo) / (c.hi - c.lo));
  }
}
