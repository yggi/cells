import type { ShowPlugin } from './plugins';
import type { Signature } from './meter';
/** Source location, 1-based line and column. */
export interface Span {
    readonly line: number;
    readonly col: number;
    readonly len: number;
}
export interface Diagnostic {
    /** `info`: something a reader should know that is not wrong (decision 063: where a score and its band don't meet). */
    readonly severity: 'error' | 'warning' | 'info';
    readonly message: string;
    readonly span: Span;
}
/**
 * A pick from a braid, Python-style: `&x[0]` first token, `&x[-1]` last, `&x[1:3]`, `&x[-1:]`, `&x[:-1]` slices,
 * `&x[::-1]` backwards (retrograde), `&x[::2]` every other. Relative: from the braid as it is turned now (a fixed
 * reader reads whatever has turned under it; a wrapped entry climbs a lap). `abs` (`&x[$0]`): as written.
 */
export type Pick = ({
    readonly kind: 'at';
    readonly i: number;
} | {
    readonly kind: 'slice';
    readonly from: number | null;
    readonly to: number | null;
    readonly step?: number | null;
}) & {
    readonly abs?: true;
};
export declare const pickLabel: (p: Pick | null) => string;
/** `[<<n]` / `[>>n]` (n defaults to 1): shifted back / forward, on top of the cell's own rotation. */
export declare const shiftLabel: (shift: number) => string;
/**
 * What an operation does to a reference's values before its tables read them: each value v becomes
 * mul·v + add. degree(&x, n) adds n (n steps up the table it is read through: degrees in a scale);
 * inverse(&x) negates (mirrored round 0). Nested, they compose: degree(inverse(&x), 4) is 4 − v.
 */
export interface ValueMap {
    readonly mul: 1 | -1;
    readonly add: number;
}
/**
 * A voicing of a stack (#1247, decision 143): its tones moved by octaves of the table they are read through (an octave: a
 * lap of it, 7 steps over a diatonic key), counted from the lowest at each onset. `invert` turns the stack n times (the
 * lowest tone up an octave each time; negative, the highest down), `drop` moves the k-th tone from the top down an octave
 * (drop-2, drop-3), `spread` moves every other tone from the second up n octaves (an open voicing at 1). `mul`: the sign of
 * the values' operations inside it (an `inverse(…)` there turns the stack upside down, so its lowest is the highest
 * written). Applied innermost first, after the values' map of what is inside each.
 */
export interface Voicing {
    readonly kind: 'invert' | 'drop' | 'spread';
    readonly n: number;
    readonly mul: 1 | -1;
}
export declare const refLabel: (r: {
    pick: Pick | null;
    shift: number;
    transpose?: number;
    degree?: number;
    slot?: string;
}) => string;
/**
 * `&name`, optionally viewed through brackets: a pick from the braid as
 * turned (`&name[0]`, `&name[-1:]`) or as written (`&name[$0]`), or a relative shift (`&name[<<]`,
 * `&name[>>2]`) — one or the other.
 */
export interface Ref {
    readonly name: string;
    readonly pick: Pick | null;
    /**
     * A slot by name (`&env[sustain]`, `&funk[bite]`, decision 063): one its map names (`SLOTS`, style.ts). Read before
     * compile as the slot's position as written (`pick` `[$2]`, `compiler/slots.ts`), so nothing after sees a name.
     */
    readonly slot?: string;
    /**
     * A digit by name (`&bar.beat`, decision 111): the digit at that level of where the cell is now. Read before compile
     * as an unnamed cell that counts it (`compiler/digits.ts`), so nothing after sees a name.
     */
    readonly digit?: string;
    /**
     * `%n` on a lookup (`over=&key%2`, decision 113): a read past the table's end climbs n laps, then comes round; `%0`
     * reads its first entry. Read before compile as an unnamed bounded copy (`compiler/bounds.ts`).
     */
    readonly bound?: number;
    readonly shift: number;
    /** ^$n: what it plays, n grid steps up (^$-n down), after its tables (absolute: a semitone on the 12). */
    readonly transpose?: number;
    /** ^n: its values n steps of its table up (^-n down), before the table reads them: degree(&x, n). */
    readonly degree?: number;
    readonly span: Span;
}
/**
 * A number is an index into the cell's `over` (decimals allowed on a root); a note by name (`C`, `F#`, `Bb3`) is a
 * pitch (`pitched`: semitones from C4, on the grid at the root of its tables, whatever they are).
 * Accidentals (`6#`, `3b`) move one step on the grid below that.
 * `&cell` splices the cell's braid; `&cell[i]`, `&cell[a:b]` splice part of it as turned (`&cell[$i]`: as written).
 */
export type Atom = {
    readonly kind: 'note';
    readonly value: number;
    readonly alter: number;
    readonly pitched?: true;
    /** Written as a diatonic mode's name (`dorian`, #363): its value the phase of even(7, 12) it names. */
    readonly mode?: true;
}
/** `~`; `_` in a cell with base= is `keep`: the base's step, as it is there (parser/base.ts replaces it). */
 | {
    readonly kind: 'rest';
    readonly keep?: true;
    readonly hold?: true;
}
/** `[0, 4, 7]`: numbers (or names) sounding together, in one step. */
 | {
    readonly kind: 'chord';
    readonly notes: readonly number[];
    readonly alters: readonly number[];
    readonly pitched?: readonly boolean[];
    readonly levels?: readonly number[];
}
/**
 * `[a b c]`: a subsequence (Strudel's mini-notation, decision 027), its steps squeezed into the one step it takes, each
 * as long as its modifiers say (`[0 2@2]`: a third and two thirds), nested as deep as wanted. With commas it is a stack,
 * every layer spanning the step: `[0 2, 4]`. A splice inside lasts its slot, not its own steps. (Commas between plain
 * numbers alone are a `chord`.)
 */
 | {
    readonly kind: 'seq';
    readonly layers: readonly (readonly Token[])[];
    /**
     * How its layers play, as Strudel's mini-notation reads them (decision 027, #337): stacked (absent: `[a b, c]`);
     * `alt`, `<a b c>`, each layer one step per lap, as `[a b c]/3` (commas stack them, `<a b, c d e>`); `choose`,
     * `[a b | c]`, one layer each time round, drawn as a choice is.
     */
    readonly mode?: 'alt' | 'choose';
    /** `x(k,n,r)`: struck where Bjorklund's k hits in n fall (turned right by r), each hit 1/n long, what it holds there. */
    readonly euclid?: Euclid;
    /** `x/n`: its part of what it holds played n times slower: `[0 2]/2` 0 on one lap, 2 on the next. */
    readonly slow?: number;
    /** A modifier's step written without brackets (`&x/2`, `&bd(3,8)`): it lasts as that step would (a splice: its steps). */
    readonly bare?: true;
}
/** [a|b|c]: one of them, chosen afresh each time round (reproducibly). */
 | {
    readonly kind: 'choice';
    readonly values: readonly number[];
    readonly alters: readonly number[];
}
/** transpose: grid steps up (or down) after its tables, absolute: &subject^$7, &subject^$-12 (&subject^1 is a degree: values). */
/** values: degree(…) / inverse(…) around it — its values moved before its tables read them. */
/** voicing: invert(…) / drop(…) / spread(…) around it — its stacks' tones moved by octaves of their table, innermost first. */
 | {
    readonly kind: 'ref';
    readonly name: string;
    readonly pick: Pick | null;
    readonly shift: number;
    readonly transpose?: number;
    readonly values?: ValueMap;
    readonly voicing?: readonly Voicing[];
    readonly slot?: string;
    readonly digit?: string;
}
/**
 * A mix chord `[&theme * &lead, …]`: its expressions as written; compile types them (algebra.ts). `gate`: the gate it
 * stands for (`declare.ts: gates`): a kit among its receivers is played as its voice, picked by the trigger.
 */
 | {
    readonly kind: 'mix';
    readonly exprs: readonly Expr[];
    readonly gate?: string;
};
/** `x(k,n,r)` on a step: its hits (the steps of n struck, turned right by r), as Strudel's euclidRot. */
export interface Euclid {
    readonly k: number;
    readonly n: number;
    /** The turn: Strudel's rotation; with `even`, even's phase. */
    readonly r: number;
    readonly hits: readonly number[];
    /** `x(even(k, n, p))` (decision 093 §6): the hits even(k, n, p)'s places, `r` its phase. */
    readonly even?: true;
}
/** An expression in a mix chord, as written: sums and products of cells and numbers. */
export type Expr = {
    readonly k: 'ref';
    readonly ref: Ref;
    readonly level?: number;
}
/** `of`: the cell of one number it is read from (decision 088), so a knob on it is known where it is a gain (decision 156). */
 | {
    readonly k: 'num';
    readonly value: number;
    readonly of?: string;
    readonly span: Span;
} | {
    readonly k: 'sum';
    readonly items: readonly {
        readonly e: Expr;
        readonly sign: 1 | -1;
    }[];
    readonly span: Span;
} | {
    readonly k: 'prod';
    readonly factors: readonly Expr[];
    readonly span: Span;
}
/** `(&a >= .25)`: 1 where it holds, 0 where it doesn't, read as a factor of a sum of values (#1258). */
 | {
    readonly k: 'cmp';
    readonly op: Comparison;
    readonly a: Expr;
    readonly b: Expr;
    readonly span: Span;
};
/** A comparison's operator (#1258): Strudel's gt, gte, lt and lte. */
export type Comparison = '>' | '>=' | '<' | '<=';
/**
 * One step of a braid, with Strudel-style modifiers:
 *  - `x!n` repeat: n copies, each taking a full footprint
 *  - `x*n` subdivide: n copies squeezed into one footprint
 *  - `x@n` elongate: one copy stretched over n footprints
 */
export interface Token {
    readonly atom: Atom;
    readonly repeat: number;
    readonly subdivide: number;
    readonly elongate: number;
    /** x?p: it is dropped with probability p (x? alone: the cell's chance=, else ½). */
    readonly chance?: number | null;
    /** x?&p: the probability read from a stepped cell where the step begins (decision 143, point 3); `chance` is then 0. */
    readonly chanceFrom?: string;
    /** x*&r: the ratchet's count read from a stepped cell where the step begins (decision 143, point 3); `subdivide` is then 1. */
    readonly subdivideBy?: string;
    /** &x:0:g: a hit's own gain (Strudel's sound fields: &hh:0:.5 half). */
    readonly level?: number;
    readonly span: Span;
}
/** What a sum adds to each note of the line it is (decision 153): the other terms, held, and a constant, in semitones. */
export interface PlusTerms {
    readonly terms: readonly {
        readonly cell: string;
        readonly shift: number;
        readonly sign: 1 | -1;
    }[];
    readonly constant: number;
}
/** A move as a braid writes it (decision 015): `^$n` n grid steps after the tables (`transpose`), `^n` n degrees of them. */
export interface Move {
    /** Turned (`play=&tune[>>1]`): the line as it plays from that step on (#1308). */
    readonly shift?: number;
    readonly transpose?: number;
    readonly degree?: number;
}
/** What sits in a cell's grid. */
/**
 * A gate (#234, docs/language/mix.md: a gate; decision 023): `&leadOut play=&tune level=&accent*&duck*.4 [&lead, &bell]`.
 * Whose notes it plays, the cells its level multiplies (each with the port it was written on: `level`, or the old
 * `velocity`, `gate`), its gain (the numbers in its level), and the voices it plays them on (a chord of voices: all of
 * them; several bare voices: a kit, the notes pick one). Read from either spelling (the old `trigger=` too).
 */
export interface GateSpec {
    /** The part it plays, as written (play=&tune). */
    readonly notes: string;
    /** play=&tune^$n, ^n (decision 058): what it plays is &tune moved, n grid steps (`transpose`) or degrees (`degree`). */
    readonly move?: Move;
    /** The cell its products read for its notes: &tune, or (moved by degrees) a copy of it, moved. */
    readonly plays: string;
    /**
     * A stack it plays (#287: `play=&drumlines`, `&drumlines [&kick, &backbeat, &hat]`): each line as written, and the cell
     * its products read for it (the line, or a copy of it moved), each played as a gate's one line is. Absent for one line.
     */
    readonly lines?: readonly {
        readonly line: string;
        readonly plays: string;
    }[];
    /** The port it was written on: `play` (or the old `trigger`). */
    readonly port: 'play' | 'trigger';
    readonly levels: readonly {
        readonly name: string;
        readonly port: string;
    }[];
    readonly gain: number;
    /** The voices (or a kit) it plays, as drawn: a kit of bare voices it made, by its members. */
    readonly receivers: readonly string[];
}
/**
 * A figure over the chord in force (decision 120): `up`, `down`, `updown`, `played` or `pick` over `laps` laps of however
 * many tones the chord has, counted from where it was struck.
 */
export interface Figure {
    readonly kind: 'up' | 'down' | 'updown' | 'played' | 'pick';
    readonly laps: number;
}
export type Braid = {
    readonly kind: 'blank';
}
/**
 * A list; written as meter(…), its steps a beat (`perBeat`) and, from a time signature, its pulses and beats (`signature`).
 * `perBeat` marks a list as a meter: the compiler reads that it is there (`compiler/resolve.ts`, and `base=` keeps it,
 * `parser/base.ts`), and so does Cell studio's roll (yggi/cell-studio src/layout/roll.ts @ df4bb5b); its value nothing reads.
 */
 | {
    readonly kind: 'list';
    readonly tokens: readonly Token[];
    readonly perBeat?: number;
    readonly signature?: Signature;
    /** A figure over the chord in force (decision 120): `up(2)`, its one step read anew at each of the line's steps. */
    readonly figure?: Figure;
    /**
     * Laps of different lengths one after another (decision 156): how many of its tokens each takes, where a number that
     * shapes the line moves at its lap. Its digits count each lap's own.
     */
    readonly laps?: readonly number[];
    /**
     * A generator's call whose value arguments read cells (decision 101): `meter(&m)`, `euclid(&k, 8)`. Compile fills
     * each cell's value into the call and parses it again (declare.ts); until then its tokens are none.
     */
    readonly deferred?: {
        readonly generator: string;
        readonly call: string;
        /** Where the call is written. */
        readonly at: Span;
        readonly reads: readonly {
            readonly ref: Ref;
            readonly kind: 'number' | 'text';
            readonly from: number;
            readonly to: number;
        }[];
    };
}
/** Running totals of intervals: scan(2 2 1 2 2 2 1) → 0 2 4 5 7 9 11, lap 12. Scales, meters, rhythms. */
 | {
    readonly kind: 'scan';
    readonly steps: readonly number[];
    readonly span: Span;
    /** `scale(&mode, …)` (#363): the cell its mode is read from, one mode (`&mode major`); compile sets the steps (declare.ts). */
    readonly mode?: Ref;
    /**
     * `even(k, n, phase)` with an argument read from a cell that is one number (decision 093, #531): `even(7, 12, &mode)`.
     * Compile sets the steps (declare.ts); until then they are a placeholder.
     */
    readonly even?: EvenArgs;
    /**
     * A key's phase read from a stepped cell (#531, decision 093 §5): compile set `steps` to its first step's mode; the
     * clocks turn the scale and its key to the phase in force at each bar line (`shiftsAt`).
     */
    readonly phaseCell?: {
        readonly name: string;
        readonly k: number;
        readonly n: number;
    };
}
/** One cycle of a waveform in n steps, −1 … 1, as Strudel's bipolar signals sampled at each step's start: sin(n) sin(2πi/n), saw(n) a ramp up, tri(n) up then down, square(n) −1 then 1. */
 | {
    readonly kind: 'wave';
    readonly shape: WaveShape;
    readonly n: number;
    readonly range?: readonly [number, number];
    readonly span: Span;
}
/**
 * n values of a noise, drawn from the cell's seed= (decision 109): white(n) each its own draw, pink(n) the sum of draws held for
 * octave-spaced runs (Voss and McCartney), brown(n, step) a reflected walk of uniform steps of ±step (a share of its range),
 * bridged so its lap's end meets its start; −1 … 1, or laid within a range after the arguments, as a wave is.
 */
 | {
    readonly kind: 'noise';
    readonly color: NoiseColor;
    readonly n: number;
    readonly step?: number;
    readonly range?: readonly [number, number];
    readonly from?: number;
    readonly span: Span;
};
/** `even(k, n, phase)`'s arguments, each a number or a cell that is one number, filled as the piece is built (decision 093). */
export interface EvenArgs {
    readonly k: number | Ref;
    readonly n: number | Ref;
    readonly phase: number | Ref;
}
/** The waveforms a braid can be written as (sin(n), saw(n), tri(n), square(n)). */
export type WaveShape = 'sin' | 'saw' | 'tri' | 'square';
/** The noises a braid can be written as (white(n), pink(n), brown(n, step)): the control-rate twins of `s=white|pink|brown` (decision 109). */
export type NoiseColor = 'white' | 'pink' | 'brown';
/**
 * How a cell moves. `step=` counts single steps, `loop=` whole turns of the braid:
 *
 *   step=1 / loop=1               one step / the whole braid per second (also 84bpm, 440hz, 44k,
 *                                 or an environment value: loop=SAMPLE_RATE)
 *   step=&x / loop=&x             one step / the whole braid per step of &x
 *   step=cycle(&x) / loop=cycle(&x)   … per full cycle of &x
 *
 * Driven forms take a chain of `*n` (n per one, faster) and `/n` (once per n, slower), n any
 * positive number, read left to right: `*3/2` is three steps per two.
 */
/** A parameter given by cells: a range scaled by them, or (no range) one cell's values as they are. */
/** A style as an attribute writes it (decision 063): a style cell (`&funk`, `&(map=style …)`), or a mix of them by weight. */
export type StylePoint = {
    readonly kind: 'cell';
    readonly ref: Ref;
} | {
    readonly kind: 'mix';
    readonly terms: readonly {
        readonly ref: Ref;
        readonly weight: number;
    }[];
};
/**
 * A style cell written as a sum (decision 146): `[&pop + &(map=style harm=.05)] ± .1`, its terms style cells and offsets on
 * the axes they name, and the reach of its area on every axis. Worked out as the text is parsed: the cell's braid is its
 * four numbers and its `reach` the area's (`parser/stylesum.ts`).
 */
export interface StyleSum {
    readonly terms: readonly ({
        readonly ref: Ref;
    } | {
        readonly offset: Readonly<Record<string, number>>;
    })[];
    readonly reach?: number;
    /** What it comes to, an axis each; none where a term has no value. */
    readonly value?: readonly number[];
    /** Its terms no line declares: a template's holes, said by the compile. */
    readonly unknown?: readonly Ref[];
    readonly span: Span;
}
/** style=: a style, or a range from one to another over the cell's scope (`style=&funk..&bossa`). */
export interface StyleSpec {
    readonly from: StylePoint;
    readonly to: StylePoint | null;
    /** `style=a..b * &curve`: where between the two ends, by a line from 0 to 1, in place of time through the scope. */
    readonly curve?: Ref;
    /**
     * `style=( a | b * w )`, a set found at each (decision 089 §2, §7): the cell's association or wish, each style with its
     * weight; `from` is its first. No one value: a pick of it, and the section's `&style`, are errors.
     */
    readonly set?: readonly {
        readonly point: StylePoint;
        readonly weight: number;
    }[];
    readonly span: Span;
}
export interface ParamCells {
    readonly range: readonly [number, number] | null;
    readonly factors: readonly Ref[];
    readonly span: Span;
    /** A blend of two waves, `s=tri..square * &x` (#411): the second wave; the first is `params.s`, the range 0 to 1 the share of the second. */
    readonly to?: string;
}
/** One factor of a rate as written: `*2` (×) or `/2` (÷). */
export interface RateOp {
    readonly op: '×' | '÷';
    readonly n: number;
}
/**
 * What a tap of a meter counts (decision 040): its pulse, its beat, a note value (its length in whole notes: `16n`
 * 1/16, `4n.` 3/8, `8t` 1/12) or the bar (`1m`). `written` is how it was spelled.
 */
export type Tap = {
    readonly written: string;
} & ({
    readonly kind: 'pulse';
} | {
    readonly kind: 'beat';
} | {
    readonly kind: 'note';
    readonly whole: number;
} | {
    readonly kind: 'bar';
});
/**
 * Where a clock comes round (decision 113): `%n` after n of its own steps (`step=cycle(&theme)%12`), `%nm` after n bars
 * on a tap (`step=1m%4m`). Its steps begin again there, and a turning table's turns with them.
 */
export interface Restart {
    readonly n: number;
    /** In bars (`%4m`, on a tap), else in the clock's own steps. */
    readonly bars: boolean;
    /** `%&c` with a stepped cell (decision 121): it comes round wherever &c strikes, a lap as long as each of its steps; `n` is then 0. */
    readonly on?: Ref;
    readonly span: Span;
}
export type StepSpec = {
    readonly whole: boolean;
    readonly restart?: Restart;
} & ({
    readonly kind: 'driven';
    readonly driver: Ref;
    readonly cycle: boolean;
    /** Steps per driver step (or cycle): `*2` 2, `/2` ½, `*3/2` 1.5. */
    readonly ratio: number;
    /** The ratio as written, factor by factor (`*3/2`: ×3, ÷2), for drawing. */
    readonly chain: readonly RateOp[];
    readonly span: Span;
} | {
    readonly kind: 'rate';
    readonly perSecond: number;
    readonly span: Span;
    readonly free?: FreeSpec;
    /** A meter's rate moved by cells (#1102, `step=60..140bpm * &take`): its range in `unit`, read at each 64n; `perSecond` its first end's. */
    readonly moves?: ParamCells & {
        readonly unit: string;
    };
}
/**
 * A tap of a meter (decision 040): `step=16n`, `step=pulse*2`, `step=&bar2:beat`. The meter is the piece's main meter
 * unless named; the chain is read as on a driven step, steps per step of the tap.
 */
 | {
    readonly kind: 'tap';
    readonly meter: Ref | null;
    readonly tap: Tap;
    readonly ratio: number;
    readonly chain: readonly RateOp[];
    readonly span: Span;
}
/** A value the environment provides, like loop=SAMPLE_RATE. */
 | {
    readonly kind: 'env';
    readonly name: string;
    readonly span: Span;
});
/**
 * map=: how a cell's values become output.
 *   amp     held: a voice's waveform (its range lerped to −1…1), or a volume
 *   lin     the same, ramping from each value to the next
 *   &table  look each value up first
 *   sample  the cell is the sound card: its entries are channels, at the sample rate
 *   edo     the cell is a grid: positions to frequencies, map=edo(n): n equal steps to the octave
 *   ed(r)   … to the ratio r instead: ed(5) (Studie II), ed(3/2) (Carlos' alpha), ed(3) (Bohlen–Pierce)
 *   ratios  the cell is a grid whose braid lists one period's tones as ratios, the
 *           last the period: map=ratios 1 9/8 5/4 4/3 3/2 5/3 15/8 2 (just intonation)
 *   db      a volume in decibels: 0 full, −6 about half, −20 a tenth (rests silent)
 *   adsr    an envelope: attack decay sustain release (seconds; sustain a level) for each note
 *   midi    the cell is a MIDI card: its entries are MIDI channels, in order; midi(c) all on channel c,
 *           midi(c, p) on output slot p (the MIDI page's pth output; slot 1 the first)
 *   role    the cell is a role: its name the role, its entries the gates that play it (decision 061)
 */
export type MapSpec = {
    readonly kind: 'amp' | 'lin' | 'sample' | 'adsr' | 'ratios' | 'db' | 'role' | 'style';
    readonly span: Span;
}
/**
 * A grid: equal steps to the period — 2 (an octave) for map=edo, r for map=ed(r). Its size (`steps`) is the map's first
 * argument, map=edo(19), map=ed(7, 3/2) (decision 040, #75); null where it doesn't say: 12.
 */
 | {
    readonly kind: 'edo';
    readonly period: number;
    readonly steps: number | null;
    readonly span: Span;
}
/** A MIDI card: each entry a channel in order (channel null), or all on one channel; on an output slot (the MIDI page's output of that number, 1 the first). */
 | {
    readonly kind: 'midi';
    readonly channel: number | null;
    readonly port: number;
    readonly span: Span;
} | {
    readonly kind: 'table';
    readonly table: Ref;
    readonly span: Span;
};
/**
 * free(default, lo..hi): a number the performer may change, within a range —
 * a slider on the node. Moving it rewrites this free(…) in the code. Also
 * free(adagio) etc.: a tempo marking's range, its middle the default.
 */
/**
 * A number read as the piece is built where the text wrote a cell (decisions 105 and 107, after 093): `seed=&s`,
 * `0!&n`, `&x[&i]`. The scanner reads the place with a placeholder and records where the cell's name is in the line;
 * compile (`compiler/built.ts`) reads the cell's value, a cell that is one number or a sum of numbers alone, writes it
 * into the line and reads the line again, so a place reads a cell exactly as it reads the number written.
 */
export interface BuiltHole {
    /** Where the cell's name (`&n`) stands in the line's text: from and to. */
    readonly from: number;
    readonly to: number;
    /** The cell it reads. */
    readonly ref: Ref;
    /** The place it fills, as the table of places writes it (`NUMBER_PLACES`' `form`): `seed=n`. */
    readonly form: string;
}
/** A line that reads cells as the piece is built: its text, where it stands, the unnamed cells it declared, and each hole. */
export interface BuiltLine {
    /** The line as the parser read it (continued lines joined, the comment gone). */
    readonly text: string;
    readonly line: number;
    /** Where each written line starts in the joined text, to place a span in the source. */
    readonly parts: readonly {
        readonly line: number;
        readonly start: number;
    }[];
    /** The names of the unnamed cells this line declared (`&( … )`, `over=scale(…)`): read again with it. */
    readonly lambdas: readonly string[];
    readonly holes: readonly BuiltHole[];
}
export interface FreeSpec {
    /** What it sets: a rate (step / loop), shift, stride, or a gain in a mix. */
    readonly key: 'step' | 'loop' | 'shift' | 'stride' | 'gain' | 'interval' | 'chance' | 'text' | 'choice' | 'param' | 'tonic' | 'braid';
    /** For key 'param': which setting (lpf, swing …) it is. */
    readonly param?: string;
    /**
     * What it sets, said exactly, where `key` and `param` name only the kind of place (#1282): a line's word (`gaps`, `each`),
     * `snap`, `figure`, `meter`, a voicing (`invert`, `drop`, `spread`). Its address keeps the kind, so bindings hold.
     */
    readonly sets?: string;
    /** Its own name for a performer, `free(0, -3..3, label="inversion")` (decision 147): shown, never read. */
    readonly label?: string;
    readonly value: number;
    /** Written unit of the value and range (bpm, hz, k), or ''. */
    readonly unit: string;
    readonly lo: number;
    readonly hi: number;
    /** Where the whole free(…) is written in the source (to rewrite it). */
    readonly span: Span;
    /** Named choices, one per whole value lo…hi (free(5, 0..15, "1 2 3 A …")): drawn as a keypad. */
    readonly labels?: readonly string[];
    /** Written as a note by name (free(D)): a pitch class 0…11, written back by its name. */
    readonly byName?: true;
    /** A count, an index, a turn (%n, x!n, &x[i] …): its value and range whole, the slider moving by ones (decision 078). */
    readonly whole?: true;
    /**
     * Read while the piece plays (its place's `moves`, decision 078 §2): a control, a cell the host holds, moved without
     * compiling again (decision 122); left out, it is read as the piece is built, and moving it compiles the piece again.
     */
    readonly played?: true;
    /** A text left free (free("867 5309")): drawn as a text field (key 'text'). */
    readonly text?: string;
    /**
     * A braid left free (free(0 2 4 ~ …), key 'braid'): its steps as written, the cell's whole braid. `hi` is its length in
     * steps (`lo` 0), the frame a recording fills, as `lo..hi` is a number's range.
     */
    readonly braid?: string;
}
export interface CellDecl {
    readonly name: string;
    readonly span: Span;
    /** Numbers left free for the performer (sliders). */
    readonly frees?: readonly FreeSpec[];
    /**
     * A fill (decision 085): a cell a plugin-fragment's code writes, written `fill()` in the fragment. A from line's copy
     * says whose and which, `fill(five_to_twelve, notes, &day)`: its fragment, its fill's name there, and the clock the
     * call site gave, then its answer as its braid (a stream's first lap, `ionian`): every reader sees a braid; realize plays a
     * stream's laps one by one (#792).
     */
    readonly fill?: {
        readonly fragment: string | null;
        readonly name: string | null;
        readonly clock: string | null;
    };
    /**
     * A text cell (decision 101): its braid one text in quotes, `&meter "3/4"`, read only by a generator's argument as the
     * piece is built (`meter(&meter)`), as a cell that is one number is (093). It plays nothing.
     */
    readonly text?: string;
    /**
     * A tape's strip (decision 117): its braid recordings laid end to end, `&tape write=&mix length=8 sound(a) sound(b)`,
     * each as written (`sound(a)`). It plays nothing of itself: the tape holds it when play begins.
     */
    readonly strip?: readonly string[];
    /** An unnamed cell, written where it's used (`&( … )`): its body as written. */
    readonly lambda?: string;
    readonly over: Ref | null;
    /**
     * base=&x: this cell is a copy of &x, changed where it says (decision 026): its braid over &x's step by step (`_`
     * keeps one), what it doesn't set taken from &x. Resolved when parsed (parser/base.ts): compile sees plain cells.
     */
    readonly base?: Ref | null;
    readonly shift: number | null;
    /**
     * The key of a `scale(name, &tonic)` (#290): the cell its shift is read from, one note (`&tonic D`), the tonic a hole
     * the text that uses the key fills. Resolved by compile (declare.ts), which sets `shift`.
     */
    readonly tonic?: Ref;
    /** A cell `readStyles` made for a style's slot read, `lpf=… * &style[bite]`: the style it reads and the slot's position (decision 063). */
    /** Cells whose one number compile read into this cell's table and left no reference to (`scale(&mode, …)`, `even(&k, &n, &mode)`): what a reader of the text still names. */
    readonly valueReads?: readonly string[];
    /** The numbers this line reads from cells as the piece is built (`seed=&s`, `0!&n`), filled by compile (decisions 105 and 107). */
    readonly built?: BuiltLine;
    readonly readsSlot?: {
        readonly cell: string;
        readonly slot: number;
        readonly named?: string;
    };
    /**
     * A named sum of notes, the line of its finest term (decision 153, `compiler/sumlines.ts`): the sum as written, and what is added to each note.
     * `names`: the cells its text names beside its line, a named sum among them by its own name, not its terms' (#1319); `lineOf`: that sum, where its line is one's.
     */
    readonly plus?: PlusTerms & {
        readonly expr: Expr;
        readonly start: string;
        readonly lines: readonly string[];
        readonly names: readonly string[];
        readonly lineOf?: string;
    };
    /** `off`: switched off — silences it and everything that reads through it or plays it. */
    readonly off: boolean;
    /** `edge`: a ramp's last value holds to the end of its lap, the next lap starting as a step; without it a ramp comes round (#1030). */
    readonly edge?: boolean;
    /** `gaps`: a reader of a harmony rests where the harmony rests, where it would hold the chord before (decision 120). */
    readonly gaps?: boolean;
    /** `hold`: its values are a held signal that starts no notes, on step= or loop= alike (#1027's (a)). */
    readonly hold?: boolean;
    /** `mirror`: the braid there and back, as written (#1030): the parser has reflected its tokens already. */
    readonly mirror?: boolean;
    /**
     * `helix=span`: each lap of the line plays its values `span` higher than the lap before (decision 113's ends, #1030): a
     * sequence (`helix=2` over a key, a third a lap), an endless glissando under `ramp`, the saw. A restart (`%n`) brings it
     * back to its first lap.
     */
    readonly helix?: number;
    /** `oneshot`: a voice plays each note as long as its envelope's attack and decay, whatever its step (a drum hit). */
    readonly oneshot?: boolean;
    /** `note=36`: a kit member's MIDI note on its kit's channel (decision 075, #560 rung 1): its name gives none. */
    readonly drumNote?: number;
    readonly step: StepSpec | null;
    readonly map: MapSpec | null;
    /** How far each step moves a stepped table (stride=7 walks a 12-cycle in fifths). */
    readonly stride: number | null;
    /**
     * How many laps a read past this table's end climbs before it comes round (0: its first entry); null, for ever. Set
     * only on the bounded copy a reader's `over=&t%n` makes (decision 113, `compiler/bounds.ts`): no line writes it.
     */
    readonly bound: number | null;
    /** A voice's own volume, acting on every note it plays (a map=adsr envelope, or any volume cell). */
    readonly env?: Ref | null;
    /** A voice's own pitch, added to every note it plays (a vibrato). */
    readonly pitch?: Ref | null;
    /** `on=&in` (#1221): its degrees count from the table's degree nearest the lowest note `&in` holds in force. */
    readonly on?: Ref;
    /** `snap=n` (#1246): what its mix plays moved onto the table it reads: 0 the nearest degree (a tie down), 1 the one below, 2 the one above, 3 left as it is. */
    readonly snap?: number;
    /** `snap=&cell` (#1246): the choice read from a stepped cell where each note starts (decision 143's moving amount). */
    readonly snapFrom?: string;
    /**
     * `tie` (#1244): a tone the step before sounds up to this one's start is held on, not struck again. `tie=0` false;
     * absent, a line stepped by the keys held ties and any other doesn't.
     */
    readonly tie?: boolean;
    /**
     * `lead` (#1243): each tone at the octave nearest a tone of the step before, within `range` (semitones from C4, each
     * end in it); with none, an octave either side of the chord as written.
     */
    readonly lead?: {
        readonly range?: readonly [number, number];
    };
    /** `each` (#1245): a chord on every note `on=` holds, not only the lowest, a tone two of them share sounding once. */
    readonly each?: boolean;
    /** How the cell is shown (never how it sounds): notes, do, scale, pattern … — the default for everything below it. */
    readonly show?: string | null;
    /** A name to show instead of &name — or, on a cell with nothing else, a note in the graph. */
    readonly label?: string | null;
    /** On a note: the piece's tags, comma-separated. */
    readonly tags?: string | null;
    /** On a piece's card: its tier of the tutorial (1 the first). */
    /** On a note: the cells it explains, drawn as links from the note (`about=&fenv`, `about=(&fenv &accent)`). */
    readonly about?: readonly Ref[];
    /** style= (decision 063): its style, or a range over its scope; on the note `&style`, the section's, which a pick reads by axis. */
    readonly style?: StyleSpec;
    /** A style cell's reach on an axis, half its area's width: `bite=0.45..0.65`, or its sugar `bite=.55 ± .1` (decisions 089 §6, 132); its value is the centre. */
    readonly reach?: Readonly<Record<string, number>>;
    /** A style cell written as a sum, its genre plus an offset (decision 146); its braid holds the numbers it comes to. */
    readonly sum?: StyleSum;
    /**
     * Sound parameters that move: lpf=&sweep (the cell's values are the parameter's),
     * lpf=200..3000 * &fenv * &accent (a range, scaled by cells from 0 to 1 — an
     * envelope among them shapes each note).
     */
    readonly paramCells?: Readonly<Record<string, ParamCells>>;
    /** A gate (#234): what it plays, how loud, on what (declare.ts reads it from play= or trigger=). */
    readonly gate?: GateSpec;
    /** play=&x^$n or play=&x^n on a cell with a braid: the move a gate plays its notes by (decision 058; declare.ts). */
    readonly playMove?: Move;
    /** read=&tape (#782): a read head spelled the new way; its tape is in `params.play`, as the old spelling's is. */
    readonly readHead?: true;
    /** laps=n: it plays n laps, then nothing it drives sounds (a piece that ends). */
    readonly laps?: number | null;
    /** size=: how large it's drawn (and how much room the layout gives it), against the others (1). */
    readonly size?: number | null;
    /** What a bare x? means here: the probability it is dropped (½ unless set; free() makes it a slider). */
    readonly chance?: number | null;
    /** chance=&p: a bare x?'s probability read from a stepped cell where the step begins (decision 143, point 3). */
    readonly chanceFrom?: string;
    /** A different sequence of chance for this cell. */
    readonly seed?: number | null;
    /** Times given as a clock: delaytime=&bar*2 (an eighth, at whatever the tempo is). */
    readonly paramClocks?: Readonly<Record<string, StepSpec>>;
    /**
     * swing= by level (#18): `swing=8n:.67`, `swing=8n:.6,16n:.55`, each a note value of a meter's and a share (params.swing
     * holds the first share). Absent for a bare `swing=.6`.
     */
    readonly swing?: readonly {
        readonly level: string;
        readonly share: number;
    }[];
    /**
     * A meter's swing read from a cell (#308): `swing=&swing` with `&swing swing=8n:2/3`, a cell that is a swing alone, as a
     * tempo is read from a cell that is a rate alone (`step=&tempo`). Resolved by compile (declare.ts), which sets `swing`.
     */
    readonly swingFrom?: Ref;
    /**
     * bend= on a meter (decision 080): a level, by note value, and the table its nodes' lengths are read from. Its depth
     * (decision 081, `bend=4n:&rubato:.5`): how far the table applies, its ratios raised to it, 1 as written (absent);
     * `depthMoves`, a depth moved by cells (`bend=4n:&rubato:&k`), read at each line of the table's span, `depth` the held one.
     */
    readonly bend?: {
        readonly level: string;
        readonly table: Ref;
        readonly depth?: number;
        readonly depthMoves?: ParamCells;
    };
    /**
     * A swing's share moved by cells (decision 081): `swing=8n:&lean`, `swing=8n:.5...75 * &k`, one level alone, read at each
     * bar line and held through the bar. `swing`'s share for the level is the held one (a range's first end, a bare cell's
     * first value: compile sets it), what a reader with no time reads.
     */
    readonly swingMoves?: {
        readonly level: string;
    } & ParamCells;
    /** legato= by level on a meter (#94): `legato=16n:.5,4n:.8`, the share a line tapping it sounds when it states none. */
    readonly legato?: readonly {
        readonly level: string;
        readonly share: number;
    }[];
    /** dough parameters (s=saw lpf=1800 …): a cell with any of these is a voice. */
    readonly params: Readonly<Record<string, number | string>>;
    readonly paramSpans: Readonly<Record<string, Span>>;
    readonly braid: Braid;
}
/**
 * A note: a cell with a label= and nothing else, no braid, clock, table, map or sound. It does nothing; it
 * explains, in the graph's margin (display.md).
 */
export declare const isNote: (d: CellDecl) => boolean;
/** A pitch term acting on a voice: `&theme`, `+ &vibrato`, `- &x`. */
export interface Term {
    readonly ref: Ref;
    readonly sign: 1 | -1;
    /** Written inside a pitch sum (`(&theme + &vibrato)`): a pitch, whatever its map. */
    readonly inSum?: boolean;
}
/**
 * One voice of a mix chord, with everything acting on it (after distributing, algebra.ts):
 *
 *   &mix [(&theme + &vibrato) * &lead * 1.2, &pedal * &bass * 0.8]
 *
 * The voice is the factor that is a sound, wherever it is written; the pitches and
 * volumes acting on it are its terms; numbers are semitones in a sum, a gain in a product.
 */
export interface Binding {
    readonly voice: Ref;
    readonly pitches: readonly Term[];
    /** Constant semitones (numbers inside a pitch sum: `(&theme + 12) * &bass`). */
    readonly offset: number;
    /** Product of the numbers in its product: amplitude. */
    readonly gain: number;
    /** The scale locks it plays through (`snap=`, #1246), the outermost first: set as its mixes are expanded. */
    readonly locks?: readonly Lock[];
    /** The voice it is multiplied by, sample by sample (`&a * &b`, ring modulation, decision 156). */
    readonly ring?: Ref;
    /** The cells of one number its gain multiplies, each once for each time: what a knob turns (decision 156). */
    readonly dials?: readonly string[];
}
/**
 * A mix that moves what it plays onto a table (`&locked over=&key snap=0 [&in * &lead]`, #1246), as a binding expanded
 * through it holds it: its pitch terms from `at` on and its constant semitones past `offset` are inside it.
 */
export interface Lock {
    readonly table: string;
    readonly tableShift: number;
    readonly snap: number;
    /** A stepped cell the choice is read from where each note starts, in place of `snap`. */
    readonly snapFrom?: string;
    /** How many of the binding's pitch terms are outside it (they come first). */
    readonly at: number;
    /** The binding's constant semitones outside it. */
    readonly offset: number;
}
export interface ParseResult {
    readonly cells: readonly CellDecl[];
    readonly diagnostics: readonly Diagnostic[];
    /** Cells whose line failed (an error says why): where they're used, not reported again as unknown. */
    readonly broken?: readonly string[];
    /** The `show=` plugins the text carries (plugins.ts). */
    readonly plugins?: readonly ShowPlugin[];
    /** Its `from` lines that take from a fragment, in the order written (decision 065); absent for none. */
    readonly takes?: readonly TakeLine[];
    /**
     * What the text offers its readers (decision 075): the heads of its own signature, bare (`&harm, &key from`: a score
     * offering its band the harmony and the key). A reader may leave one unread, and it is not said to be silent. Absent for none.
     */
    readonly offers?: readonly string[];
}
/** A `from` line (decisions 054, 059): the fragment's id, the names it asks for, and where the line is. */
export interface TakeLine {
    readonly id: string;
    /** The names it asks for (`&bd`), or null for every name the fragment defines (`use * from …`). */
    readonly names: readonly string[] | null;
    readonly span: Span;
}
