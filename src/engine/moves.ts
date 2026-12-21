/**
 * What a note-start control moves (decision 122 §3, #1081): a played `free()` read as notes start (a tempo, a rate, a
 * swing's share, a gain in a mix, a gate's level, a style's axis) changes numbers of the compiled piece, and nothing of
 * its shape. `movesOf` finds those numbers once, as the piece loads: the text compiled at two more values of the
 * control, each number that moves read as affine in the value (a share, a gain, a rate in bpm) or in its inverse (a
 * length in seconds, a delay written as a note value under a tempo). A set is then the piece with those numbers moved
 * (`patch`), its plan laid again, with no compile: the player swaps it in as it swaps a load (keepBeat, keepBar).
 *
 * A control whose value moves the piece's shape (how many steps, which cells, a text) or a number neither way is built:
 * it says why, and a set on it is a load.
 */
import { compileSource } from './compile';
import { freeList, withHeld } from './held';
import type { CompileOptions, CompileResult, Env } from './program';

/** A number the control moves: where it is, and how (`a + b·v`, or `a + b/v`). */
interface Moved {
  readonly path: readonly (string | number)[];
  readonly a: number;
  readonly b: number;
  readonly inverse: boolean;
}

export type Moves =
  | {
      readonly free: number;
      /** Where each number it moves is, joined: two controls that move one number can't both be patched. */
      readonly paths: readonly string[];
      /** The piece with its numbers at `value` (onto another control's patch of it, where given). */
      patch(value: number, onto?: CompileResult): CompileResult;
    }
  | { readonly free: number; readonly why: string };

/** What a compiled piece holds that isn't the piece: where things are written, what is said about them. */
const SKIP = new Set(['diagnostics', 'unknown', 'span', 'spans', 'paramSpans', 'plugins', 'frees', 'expanded']);
/** How close a third value's number must be to the line through two to be on it, relative: a number the compiler writes rounded (a delay as a note value, to 6 decimals) is on it. */
const ON_LINE = 1e-5;

const kindOf = (x: unknown) => (x === null ? 'null' : x instanceof Map ? 'map' : Array.isArray(x) ? 'array' : typeof x);

/** The numbers that differ among three compiles at values v0, v1, v2, each fitted; or why they can't be. */
function diff(x0: unknown, x1: unknown, x2: unknown, v: readonly [number, number, number], path: (string | number)[], out: Moved[]): string | null {
  const k = kindOf(x0);
  if (k !== kindOf(x1) || k !== kindOf(x2)) return `${path.join('.')} changes kind`;
  if (k === 'number') {
    const [a0, a1, a2] = [x0, x1, x2] as number[];
    if (Object.is(a0, a1) && Object.is(a0, a2)) return null;
    if (![a0, a1, a2].every(Number.isFinite)) return `${path.join('.')} isn't a finite number`;
    for (const inverse of [false, true]) {
      const [u0, u1, u2] = inverse ? v.map((x) => 1 / x) : v;
      const b = (a1 - a0) / (u1! - u0!);
      const a = a0 - b * u0!;
      if (Math.abs(a + b * u2! - a2) <= ON_LINE * Math.max(1, Math.abs(a2))) {
        out.push({ path: [...path], a, b, inverse });
        return null;
      }
    }
    return `${path.join('.')} moves neither with the value nor with its inverse`;
  }
  if (k === 'map') {
    const [m0, m1, m2] = [x0, x1, x2] as Map<unknown, unknown>[];
    if (m0!.size !== m1!.size || m0!.size !== m2!.size) return `${path.join('.')} changes size`;
    for (const [key, y0] of m0!) {
      if (!m1!.has(key) || !m2!.has(key)) return `${path.join('.')} changes its keys`;
      const why = diff(y0, m1!.get(key), m2!.get(key), v, [...path, String(key)], out);
      if (why) return why;
    }
    return null;
  }
  if (k === 'array') {
    const [l0, l1, l2] = [x0, x1, x2] as unknown[][];
    if (l0!.length !== l1!.length || l0!.length !== l2!.length) return `${path.join('.')} changes length`;
    for (let i = 0; i < l0!.length; i++) {
      const why = diff(l0![i], l1![i], l2![i], v, [...path, i], out);
      if (why) return why;
    }
    return null;
  }
  if (k === 'object') {
    const [o0, o1, o2] = [x0, x1, x2] as Record<string, unknown>[];
    const keys = Object.keys(o0!).filter((key) => !SKIP.has(key));
    for (const key of new Set([...keys, ...Object.keys(o1!).filter((key) => !SKIP.has(key))])) {
      const why = diff(o0![key], o1![key], o2![key], v, [...path, key], out);
      if (why) return why;
    }
    return null;
  }
  // (a string, a boolean, undefined: the same, or the shape moved)
  return x0 === x1 && x0 === x2 ? null : `${path.join('.')} changes`;
}

/** The piece with one number replaced: each container on its path copied, the rest shared. */
function setAt(x: unknown, path: readonly (string | number)[], i: number, value: number): unknown {
  if (i === path.length) return value;
  const key = path[i]!;
  if (x instanceof Map) {
    const own = [...x.keys()].find((k) => String(k) === key);
    const out = new Map(x);
    out.set(own, setAt(x.get(own), path, i + 1, value));
    return out;
  }
  if (Array.isArray(x)) {
    const out = [...x];
    out[key as number] = setAt(x[key as number], path, i + 1, value);
    return out;
  }
  const o = x as Record<string, unknown>;
  return { ...o, [key]: setAt(o[key as string], path, i + 1, value) };
}

/**
 * What the `free()` at place `free` moves in `result` (compiled from `source`): found by compiling the text twice more,
 * the value held at two other points of its range. Run as a piece loads, never as it plays.
 */
export function movesOf(
  source: string,
  result: CompileResult,
  free: number,
  spec: { readonly value: number; readonly lo: number; readonly hi: number },
  how: { readonly env?: Env; readonly compile?: CompileOptions; readonly onCompile?: () => void } = {},
): Moves {
  const { value: v0, lo, hi } = spec;
  if (!(hi > lo)) return { free, why: 'its range has no width' };
  // (two other values inside its range, as its slider writes them (rounded to its step): away from the one written,
  // from each other, and from 0, where a rate's inverse is undefined; its ends left for last, where a share may vanish)
  const found: { r: CompileResult; w: number }[] = [];
  for (const share of [0.31, 0.77, 0.9, 0.1, 0.55, 0.45, 0, 1]) {
    if (found.length === 2) break;
    const v = lo + (hi - lo) * share;
    if (v === 0) continue;
    how.onCompile?.();
    const r = compileSource(withHeld(source, result, new Map([[free, v]])), how.env, how.compile ?? {});
    if (!r.ok) return { free, why: 'the piece does not compile at every value of its range' };
    const w = freeList(r)[free]?.value;
    if (w === undefined || w === 0 || w === v0 || found.some((x) => x.w === w)) continue;
    found.push({ r, w });
  }
  if (found.length < 2) return { free, why: 'its range has too few values' };
  const [{ r: r1, w: w1 }, { r: r2, w: w2 }] = found as [(typeof found)[0], (typeof found)[0]];
  const moved: Moved[] = [];
  const why = diff(result, r1, r2, [v0, w1, w2], [], moved);
  if (why) return { free, why: `it moves the piece's shape (${why}): a load moves it` };
  return {
    free,
    paths: moved.map((m) => m.path.join('\u0000')),
    patch: (value: number, onto: CompileResult = result) => {
      let out: unknown = onto;
      for (const m of moved) out = setAt(out, m.path, 0, m.a + m.b * (m.inverse ? 1 / value : value));
      return out as CompileResult;
    },
  };
}
