/**
 * Subsequences (`[0 2 4]`, decision 027): a step that holds steps, squeezed into its own length, stacked with commas
 * (`[0 2, 4]`), and Strudel's other forms of one (#337): `<a b c>` one per lap, `x/n` slowed, `x(k,n,r)` struck by a
 * euclid, `[a b|c]` a choice of sequences. What every reading of a braid's timing shares: where each step inside plays
 * (`slots`), what a step holds at the bottom (`leaves`), and a step's numbers moved (`mapLeaves`).
 */
import type { Atom } from './ast';

/** An atom that isn't a subsequence: a note, a rest, a chord, a choice, a splice or a mix. */
export type Leaf = Exclude<Atom, { kind: 'seq' }>;

/** A step as the readings of a braid see it: a token or a unit. */
interface Step {
  readonly atom: Atom;
  readonly repeat: number;
  readonly subdivide: number;
  readonly elongate: number;
  readonly chance?: number | null;
  /** x?&p: the probability read from a stepped cell at the step (decision 143). */
  readonly chanceFrom?: string;
  /** x*&r: the ratchet's count read from a stepped cell at the step (decision 143). */
  readonly subdivideBy?: string;
  /** &x:0:g: a hit's own gain. */
  readonly level?: number;
}

/**
 * A step's chance as a slot holds it: a probability, the cell's chance= (null), or a stepped cell's name, read where the
 * step begins (`x?&p`, decision 143).
 */
export type Odds = number | null | string;

/**
 * A ratchet whose count a stepped cell gives (`x*&r`, decision 143): what plays in it is placed once, the frame's whole
 * length, and copied as many times as the cell reads where the frame begins. Where a slot sits in its frame, as shares of
 * the frame: from `offset`, `share` of it long, so a frame moved or stretched with its slot is still found from it.
 */
export interface Ratchet {
  readonly cell: string;
  readonly offset: number;
  readonly share: number;
  /**
   * Where what it holds alternates or chooses (#1329): the laps of its content the slot sounds on and the choices it is in
   * there, each choice's `at` a share of a lap of that content. Count n plays content laps nL … nL + n − 1 on the frame's lap L.
   */
  readonly within?: { readonly of: number; readonly is: number; readonly picks: readonly Chosen[] };
  /** Lap L of its frame from the lap around it, each `(lap · mul + add) / div` rounded down, the outermost first. */
  readonly lap?: readonly LapStep[];
}

/** One step from a lap to the lap of what plays inside it: a slowing divides, a ratchet multiplies, a hit held over laps subtracts. */
export type LapStep = readonly [mul: number, add: number, div: number];

/** Whether a step in `ratchets` sounds on `lap` with each ratchet counted once: what a line read as a held value holds. */
export function soundsOnce(ratchets: readonly Ratchet[] | undefined, lap: number): boolean {
  for (const r of ratchets ?? []) {
    lap = innerLap(r, lap);
    if (r.within && mod(lap, r.within.of) !== r.within.is) return false;
  }
  return true;
}

/** The lap of a ratchet's frame on a lap around it. */
export const innerLap = (r: Ratchet, lap: number): number => (r.lap ?? []).reduce((l, [mul, add, div]) => Math.floor((l * mul + add) / div), lap);

/** A hit's ratchets with a step between laps put round them: on the outermost, and only where a lap is read inside. */
function roundRatchets(ratchets: readonly Ratchet[] | undefined, step: LapStep): { ratchets?: readonly Ratchet[] } {
  if (!ratchets?.some((r) => r.within)) return ratchets ? { ratchets } : {};
  const [first, ...rest] = ratchets;
  return { ratchets: [{ ...first!, lap: [step, ...(first!.lap ?? [])] }, ...rest] };
}

/** What a step holds at the bottom, in order (a subsequence's steps, layer by layer, nested ones opened). */
export function leaves(a: Atom): Leaf[] {
  return a.kind === 'seq' ? a.layers.flatMap((l) => l.flatMap((t) => leaves(t.atom))) : [a];
}

/** Every step inside a subsequence, nested ones too, in order (none for any other atom). */
export function innerSteps<T extends Step>(a: Atom): T[] {
  return a.kind === 'seq' ? a.layers.flatMap((l) => l.flatMap((t) => [t as unknown as T, ...innerSteps<T>(t.atom)])) : [];
}

/** A step with each leaf moved by `f` (a subsequence keeps its shape). */
export function mapLeaves(a: Atom, f: (l: Leaf) => Atom): Atom {
  return a.kind === 'seq' ? { ...a, layers: a.layers.map((l) => l.map((t) => ({ ...t, atom: mapLeaves(t.atom, f) }))) } : f(a);
}

/** How many notes a step stands for, its repeats and ratchets counted, nested ones opened (`each`: a leaf's; a euclid's hits each as many). */
export function countOf(u: Step, each: (l: Leaf) => number): number {
  const a = u.atom;
  const one = a.kind === 'seq' ? a.layers.reduce((s, l) => s + l.reduce((x, t) => x + countOf(t, each), 0), 0) * (a.euclid?.k ?? 1) : each(a);
  return u.repeat * u.subdivide * one;
}

/** The laps a step sounds on: those where lap mod `of` is `is` (`<0 2>`: 0 on even laps, 2 on odd). */
export interface Laps {
  readonly of: number;
  readonly is: number;
}

/**
 * A choice of sequences a slot is in (`[0 2|4]`): it sounds when option `is` of `of` is drawn. The draw is thrown once
 * per lap of the choice's own frame, keyed on `id` and on where that lap of the frame begins: `lap` laps from the
 * slot's own lap, at step `at` (in the braid's steps).
 */
export interface Chosen {
  readonly id: string;
  readonly of: number;
  readonly is: number;
  readonly lap: number;
  readonly at: number;
}

/** One place a leaf plays in a braid: from `at` for `dur`, in the braid's steps. */
export interface Slot<A = Leaf> {
  readonly atom: A;
  readonly at: number;
  readonly dur: number;
  /** The x?p of the steps it is in, outermost first (null: the cell's chance=; a name: a stepped cell's, decision 143). */
  readonly chances: readonly Odds[];
  /** The x*&r it is in, outermost first (decision 143). */
  readonly ratchets?: readonly Ratchet[];
  /** The step of the braid it is in (its index in `units`). */
  readonly top: number;
  /** Its gain (&x:0:g), times the gains of the steps it is in; none written: absent. */
  readonly level?: number;
  /** `<a b>`, `x/n`: the laps it sounds on (absent: every lap). */
  readonly laps?: Laps;
  /** `[a b|c]`: the choices it is in. */
  readonly chosen?: readonly Chosen[];
}

/**
 * A leaf's play, as Strudel queries a pattern (decision 027, #337): a lap of a step's frame is a lap of the cell (a
 * subsequence's steps see the lap their step sees, as Strudel's sequence passes its cycle on). Placed in the braid's
 * steps, from `at` for `dur` (a slowed step's can run past its lap, as Strudel's whole does), on the laps where
 * lap mod `of` is `is`, in the choices `picks`.
 */
export interface Hit<A> {
  readonly atom: A;
  readonly at: number;
  readonly dur: number;
  readonly of: number;
  readonly is: number;
  readonly chances: readonly Odds[];
  readonly ratchets?: readonly Ratchet[];
  readonly level?: number;
  readonly picks: readonly Chosen[];
}

/** What a leaf holds in a frame from `at`, `dur` long: itself, once (flatten: a splice's notes). */
type LeafHits<A> = (a: Leaf, at: number, dur: number) => readonly Hit<A>[];

const EPS = 1e-9;
const floor = (x: number) => Math.floor(x + EPS);
const mod = (a: number, m: number) => ((a % m) + m) % m;
const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
const lcm = (a: number, b: number) => (a / gcd(a, b)) * b;
/** a⁻¹ mod m (a and m coprime). */
function inverse(a: number, m: number): number {
  let [r0, r1, t0, t1] = [mod(a, m), m, 1, 0];
  while (r1 !== 0) {
    const q = Math.floor(r0 / r1);
    [r0, r1, t0, t1] = [r1, r0 - q * r1, t1, t0 - q * t1];
  }
  return mod(t0, m);
}

/** A layer's length in its steps' holds and repeats. */
const weight = (layer: readonly Step[]) => layer.reduce((x, t) => x + t.elongate * t.repeat, 0);

/**
 * How many laps a step takes to come round, at most (`<0 2>` 2, `[0 2]/3` 3, `<0 <2 4>>` 4): its alternations' lengths
 * and slowings multiplied out. A ratchet only shortens it.
 */
export function lapsOf(a: Atom): number {
  if (a.kind !== 'seq') return 1;
  const layer = (l: readonly Step[]) => l.reduce((m, t) => lcm(m, lapsOf(t.atom)), 1) * (a.mode === 'alt' ? weight(l) : 1);
  return a.layers.reduce((m, l) => lcm(m, layer(l)), 1) * (a.slow ?? 1);
}

/** A leaf as itself: one hit, all of its frame, every lap. */
export const whole = <A>(atom: A, at: number, dur: number): Hit<A>[] => [{ atom, at, dur, of: 1, is: 0, chances: [], picks: [] }];

/**
 * `x/n` (Strudel's slow) in a frame from `from`, `dur` long: what it holds stretched over n laps, each lap playing its
 * part. (A choice's frame, `lap` laps and `at` from the hit's, is moved with it.)
 */
function slowed<A>(hs: readonly Hit<A>[], n: number, from: number, dur: number): Hit<A>[] {
  return hs.map((h) => {
    const t = n * (h.is + (h.at - from) / dur);
    const lap = floor(t);
    const of = h.of * n;
    return {
      ...h,
      // (the lap it was on: this one less the laps it begins after its own, over n)
      ...roundRatchets(h.ratchets, [1, n * h.is - lap, n]),
      at: from + Math.max(0, t - lap) * dur,
      dur: h.dur * n,
      of,
      is: mod(lap, of),
      picks: h.picks.map((p) => {
        const f = n * (h.is + p.lap + (p.at - from) / dur) - lap;
        const k = floor(f);
        return { ...p, lap: k, at: from + Math.max(0, f - k) * dur };
      }),
    };
  });
}

/**
 * `x(k,n,r)` (Strudel's euclidRot, a struct) in a frame: a hit 1/n of it long where each of the k falls, playing what
 * the step holds as that hit begins (a note begun before it and held over it too, a lap or more before; under a rest,
 * nothing).
 */
function struck<A>(hs: readonly Hit<A>[], e: { readonly n: number; readonly hits: readonly number[] }, from: number, dur: number): Hit<A>[] {
  const out: Hit<A>[] = [];
  for (const i of e.hits) {
    const p = i / e.n;
    for (const h of hs) {
      const o = (h.at - from) / dur;
      const d = h.dur / dur;
      for (let m = 0; m < o + d; m++)
        if (o <= m + p + EPS && m + p < o + d - EPS)
          out.push({
            ...h,
            ...roundRatchets(h.ratchets, [1, -m, 1]),
            at: from + p * dur,
            dur: dur / e.n,
            is: mod(h.is + m, h.of),
            picks: h.picks.map((q) => ({ ...q, lap: q.lap - m })),
          });
    }
  }
  return out;
}

/** What a step holds in one frame, from `from`, `dur` long: a leaf; a subsequence's layers stacked, alternated or chosen, struck, slowed. */
function holds<A>(a: Atom, from: number, dur: number, id: string, ctx: Ctx, leaf: LeafHits<A>): Hit<A>[] {
  if (a.kind !== 'seq') return leaf(a, from, dur).map((h) => ({ ...h, chances: [...ctx.chances, ...h.chances], ...lv(ctx.level, h.level) }));
  let hs = a.layers.flatMap((l, i) => {
    const all = weight(l);
    const seq: Hit<A>[] = [];
    let b = 0;
    l.forEach((t, j) => {
      seq.push(...place(t, from + (b * dur) / all, (t.elongate * dur) / all, `${id}/${i}.${j}`, ctx, leaf));
      b += t.elongate * t.repeat;
    });
    // <a b c>: Strudel's [a b c]/3, a step a lap; [a b|c]: one layer, drawn each lap of its frame
    if (a.mode === 'alt') return slowed(seq, all, from, dur);
    if (a.mode === 'choose') return seq.map((h) => ({ ...h, picks: [...h.picks, { id, of: a.layers.length, is: i, lap: 0, at: from }] }));
    return seq;
  });
  if (a.euclid) hs = struck(hs, a.euclid, from, dur);
  if (a.slow && a.slow > 1) hs = slowed(hs, a.slow, from, dur);
  return hs;
}

/** The x?p and gain of the steps a step is in, outermost first. */
interface Ctx {
  readonly chances: readonly Odds[];
  readonly level: number | undefined;
}
const lv = (outer: number | undefined, own: number | undefined) => {
  const l = own === undefined ? outer : outer === undefined ? own : own * outer;
  return l === undefined ? {} : { level: l };
};

/**
 * A step from `at`, each copy `foot` long (!n), ratcheted (*n: Strudel's fast, n laps of what it holds in one, lap L
 * playing its laps nL … nL + n − 1). The order is fixed, whatever the order written: `(k,n,r)`, `/n`, `*n`, `!n`.
 */
function place<A>(u: Step, at: number, foot: number, id: string, outer: Ctx, leaf: LeafHits<A>): Hit<A>[] {
  const ctx: Ctx = {
    chances: u.chance === undefined ? outer.chances : [...outer.chances, u.chanceFrom ?? u.chance],
    level: u.level === undefined ? outer.level : u.level * (outer.level ?? 1),
  };
  // (x*&r: placed once, its frame the whole step, each slot marked with where it sits in it: copied as it plays)
  const n = u.subdivideBy ? 1 : u.subdivide;
  const dur = foot / n;
  // (the laps and choices of what it holds are its copies', so they go with it, #1329)
  const framed = (h: Hit<A>, from: number): Hit<A> => {
    if (!u.subdivideBy) return h;
    const within = h.of === 1 && !h.picks.length ? {} : { within: { of: h.of, is: h.is, picks: h.picks.map((p) => ({ ...p, at: (p.at - from) / dur })) } };
    return { ...h, of: 1, is: 0, picks: [], ratchets: [{ cell: u.subdivideBy, offset: (h.at - from) / dur, share: h.dur / dur, ...within }, ...(h.ratchets ?? [])] };
  };
  const out: Hit<A>[] = [];
  for (let r = 0; r < u.repeat; r++)
    for (let j = 0; j < n; j++) {
      const from = at + r * foot + j * dur;
      for (const h of holds(u.atom, from, dur, id, ctx, leaf).map((x) => framed(x, from))) {
        if (n === 1 || (h.of === 1 && !h.picks.length)) {
          out.push(n === 1 ? h : { ...h, ...roundRatchets(h.ratchets, [n, j, 1]) });
          continue;
        }
        // (its lap nL + j is one it sounds on: nL + j ≡ is, mod of; a choice's frame k content laps away is k copies away)
        const g = gcd(n, h.of);
        if (mod(h.is - j, g) !== 0) continue;
        const of = h.of / g;
        const is = of === 1 ? 0 : mod(((h.is - j) / g) * inverse(n / g, of), of);
        out.push({
          ...h,
          ...roundRatchets(h.ratchets, [n, j, 1]),
          of,
          is,
          picks: h.picks.map((p) => {
            const m = j + p.lap;
            return { ...p, lap: Math.floor(m / n), at: p.at + (mod(m, n) - j) * dur };
          }),
        });
      }
    }
  return out;
}

/** How long a step lasts, in a braid's steps, before its hold: a leaf `unit`, a subsequence one (one written bare, `&x/2`, as its step would). */
export function footOf(a: Atom, unit: (a: Leaf) => number): number {
  if (a.kind !== 'seq') return unit(a);
  if (!a.bare) return 1;
  const t = a.layers[0][0];
  return footOf(t.atom, unit) * t.elongate;
}

/**
 * Where each leaf of a braid plays, in its own steps: a step lasts `unit` (a splice: its steps; anything else one)
 * times its hold (@n), n times over (!n), ratcheted (*n) inside that. A subsequence takes one step and shares it out
 * among its steps, each by its hold and repeats (`[0 2@2]`: a third and two thirds; a splice inside one slot, its own
 * steps squeezed into it); its layers (`[0 2, 4]`) each span all of it. `<a b>`, `x/n`, `x(k,n,r)` and `[a b|c]` play
 * as Strudel's mini-notation does, a lap of the braid its cycle: each slot with the laps it sounds on and the choices
 * it is in. `leaf` is what a leaf holds in its frame (flatten: a splice's own notes); `id` names the choices.
 */
export function placed<A>(units: readonly Step[], unit: (a: Leaf) => number, leaf: LeafHits<A>, id = ''): Slot<A>[] {
  const out: Slot<A>[] = [];
  let base = 0;
  units.forEach((u, top) => {
    const foot = footOf(u.atom, unit) * u.elongate;
    for (const h of place(u, base, foot, `${id}${top}`, { chances: [], level: undefined }, leaf))
      out.push({
        atom: h.atom,
        at: h.at,
        dur: h.dur,
        chances: h.chances,
        ...(h.ratchets ? { ratchets: h.ratchets } : {}),
        top,
        ...(h.level === undefined ? {} : { level: h.level }),
        ...(h.of > 1 ? { laps: { of: h.of, is: h.is } } : {}),
        ...(h.picks.length ? { chosen: h.picks } : {}),
      });
    base += foot * u.repeat;
  });
  return out;
}

/** Where each leaf of a braid plays, in its own steps (`placed`, each leaf as itself). */
export const slots = (units: readonly Step[], unit: (a: Leaf) => number): Slot[] => placed(units, unit, whole);
