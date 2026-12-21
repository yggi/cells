/**
 * What a reader does to what it carries (docs/notes/nets.md, "a tap is (net, transform)", its tap a reader since decision
 * 044): the transform written where a name is read, as data. A wire of the graph (engine/graph.ts) carries one per place its name is written; its label is
 * drawn from them (`edgeLabel`), so the label and the transform can't disagree.
 */
import { pickLabel, shiftLabel, type Pick, type RateOp, type Voicing } from './ast';

/** One step of a transform, applied in order (as the language applies them: a pick, a shift, the values' operations, then the tables, then a transposition). */
export type TransformStep =
  /** A slice or a pick of the steps as written: `[a:b]`, `[i]`, `[::-1]`; a slot by its name, `&style[bite]` (`slot`, decision 063: the pick is its position, the label says the name). */
  | { readonly kind: 'pick'; readonly pick: Pick; readonly slot?: string }
  /**
   * A delay: `by` steps behind (`[<<n]`; `[>>n]` is −n: on a table read through over=, a rotation) or, on a tape's
   * read head, `by` tape-seconds after its write head (`at=`).
   */
  | { readonly kind: 'delay'; readonly by: number; readonly unit: 'step' | 'second' }
  /** `degree(…, n)`: n steps up the table it is read through, before the tables read it. */
  | { readonly kind: 'degree'; readonly by: number }
  /** `inverse(…)`: the values mirrored round 0, before the tables read them. */
  | { readonly kind: 'inverse' }
  /** `invert(…, n)`, `drop(…, k)`, `spread(…, n)`: a stack's tones moved by octaves of its table (#1247). */
  | { readonly kind: 'voicing'; readonly voicing: Voicing }
  /** A transposition after the tables: `^$n` grid steps, or `+n` semitones (a number in a pitch sum). */
  | { readonly kind: 'transpose'; readonly by: number; readonly unit: 'grid' | 'semitone' }
  /** Subtracted in a pitch sum (`− &x`). */
  | { readonly kind: 'negate' }
  /** A gain: a voice's level in a mix (`&lead * .4`). */
  | { readonly kind: 'gain'; readonly by: number }
  /**
   * A rate (step= / loop=): the driver's ticks multiplied (`*n`) and divided (`/n`) left to right, as written; once per
   * cycle of the driver (`cycle(&x)`) rather than per step; the whole braid per tick (`loop=`); through a spring (`belt=`).
   */
  | {
      readonly kind: 'rate';
      readonly by: readonly RateOp[];
      readonly per: 'step' | 'cycle';
      readonly whole: boolean;
      readonly belt?: number;
      /** The tap of a meter this step reads, as written (`8n`, `pulse*2`; the wire already goes to the meter it names): what a rate says in place of the driver's own steps. */
      readonly tap?: string;
    };

export type Transform = readonly TransformStep[];

/** `×2÷3`: a rate's chain, as written. */
export const rateChain = (by: readonly RateOp[]) => by.map((r) => `${r.op}${r.n}`).join('');

const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}`;

/** One step, as the label shows it (close to how it is written). */
export function stepLabel(s: TransformStep): string {
  switch (s.kind) {
    case 'pick':
      return s.slot ? `[${s.slot}]` : pickLabel(s.pick);
    case 'delay':
      return s.unit === 'step' ? shiftLabel(-s.by) : `at=${+s.by.toFixed(3)}`;
    case 'degree':
      return `^${s.by}`;
    case 'inverse':
      return 'inverse';
    case 'voicing':
      return `${s.voicing.kind} ${s.voicing.n}`;
    case 'transpose':
      return s.unit === 'grid' ? `^$${s.by}` : signed(s.by);
    case 'negate':
      return '−';
    case 'gain':
      return `×${+s.by.toFixed(3)}`;
    case 'rate':
      return [s.whole ? 'loop' : '', s.tap ?? '', (s.per === 'cycle' ? '⟳' : '') + rateChain(s.by), s.belt !== undefined ? '· belt' : ''].filter(Boolean).join(' ');
  }
}

/** A transform as the label shows it: its steps in order. */
export const transformLabel = (t: Transform): string => t.map(stepLabel).filter(Boolean).join(' ');

/** Ports a label doesn't name: the structure (a table, a ref, a step, a mix, a MIDI card's entry, a product's voice, a note's link) and what plays a voice. Any other is an attribute (`fm`, `lpf`, `write` …), named. */
const UNNAMED = new Set(['over', 'braid', 'step', 'mix', 'midi', 'is', 'about', 'voice', 'env', 'level', 'pitch']);
/** A port that is an attribute of the reader (`fm=`, `lpf=`, `write=` …): its label names it. */
export const isAttribute = (port: string) => !UNNAMED.has(port);
/** How a port combines what it carries with the rest: an envelope and a level multiply, a pitch adds (a negated one: its `−` says so). */
const OPERATOR: Readonly<Record<string, (t: Transform) => string>> = {
  env: () => '×',
  level: () => '×',
  pitch: (t) => (t.some((s) => s.kind === 'negate') ? '' : '+'),
};

/** At most this many different transforms are named on one label (a keypad's twelve picks: three, then …). */
const NAMED = 3;

/**
 * An edge's label: how many slots of it are written (`×2`), the attribute it feeds, what each place it is written does
 * (the different ones, in order: the first three, then …), and how its port combines it. Undefined when there is nothing to say.
 * A relative pick into a braid isn't said: its strand leaves the entry it reads; an absolute one ([$0]) is, on its wire from the hub.
 */
export function edgeLabel(e: { readonly port: string; readonly count: number; readonly transforms: readonly Transform[] }): string | undefined {
  // (a relative pick into a braid is drawn: a strand from its entry — it needs no words, nor does how many there are)
  const drawn = (st: Transform[number]) => e.port === 'braid' && st.kind === 'pick' && !st.pick.abs;
  const told = e.transforms.map((t) => t.filter((st) => !drawn(st)));
  const each = [...new Set(told.map(transformLabel))].filter(Boolean);
  const picked = e.transforms.length > 0 && e.transforms.every((t) => t.length > 0 && t.every(drawn));
  const parts = [
    e.count > 1 && !picked ? `×${e.count}` : '',
    isAttribute(e.port) ? e.port : '',
    ...each.slice(0, NAMED),
    each.length > NAMED ? '…' : '',
    OPERATOR[e.port]?.(e.transforms[0] ?? []) ?? '',
  ];
  return parts.filter(Boolean).join(' ') || undefined;
}
