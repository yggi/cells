/** Phase 1: the declarations — one per name, the default grid and scale() tables added, over= chains known and acyclic. */
import { valueSumOf } from '../valuesum';
import { builtNumber, unreadHoles } from './built';
import { refLabel, type Atom, type Braid, type CellDecl, type FreeSpec, type Expr, type Ref, type Span, type Token } from '../ast';
import { MAX_SPLICE_DEPTH, ROOT } from '../program';
import { evenProblem, evenSteps, parseGenerator, SCALE_KEY } from '../parser/generators';
import { LineError, LineScanner } from '../parser/scanner';
import { PLAYED_AS, makesVoice } from '../attributes';
import { IMPLICIT, isRootDecl, tableOf, unitsOf } from './tables';
import { countedTokens, digitCell } from './digits';
import { leaves } from '../subseq';
import { overdub } from '../parser/base';
import type { Ctx } from './context';
import { diatonicSteps, mod } from '../../theory/modes';
import { perSecond as rateIn } from '../parser/units';

/** The declarations, as declare() hands them on. */
export interface Declared {
  /** Every cell's declaration by name, the implicit ones (the default grid, scale() tables) included. */
  readonly decls: ReadonlyMap<string, CellDecl>;
  /** Cells added for a scale(tonic, phase) shorthand, or the kit of a stepped braid of voices: not drawn. */
  readonly implicit: ReadonlySet<string>;
  /** The default grid wasn't declared, so it was added. */
  readonly implicitRoot: boolean;
  /** Which cells' over= chains are sound (known, acyclic). */
  readonly overOk: ReadonlyMap<string, boolean>;
  /**
   * Sections of an arrangement (decisions 016 and 044), each to its table: a stepped table of names
   * (`&sections step=&bar &keys &drums`) declares the names it doesn't find as its sections, each stepped as the table
   * was; the table is then a table.
   */
  readonly sections: ReadonlyMap<string, string>;
  /** The stacks a gate plays (#287: `&drums play=&drumlines &kit`): parts, each line played, not mixes of their own. */
  readonly stacks: ReadonlySet<string>;
  /** The piece's main key: the first cell in the text whose braid is `scale(…)`. */
  readonly mainKey?: string;
}

export function declare(ctx: Ctx): Declared {
  const { parsed, error, unknownCell } = ctx;
  const decls = new Map<string, CellDecl>();
  const implicit = new Set<string>();
  for (const c of parsed.cells) {
    if (decls.has(c.name)) error(`&${c.name} is already defined on line ${decls.get(c.name)!.span.line}`, c.span);
    else decls.set(c.name, c);
  }
  const mainKey = mainKeyOf(decls);
  // (a generator's arguments read from cells first, decision 101: a meter written meter(&m) is its meter before any pass reads it)
  unreadHoles(ctx, decls);
  meters(ctx, decls);
  tonics(ctx, decls);
  modes(ctx, decls);
  evens(ctx, decls);
  swings(ctx, decls);
  movingSwings(ctx, decls);
  movingRates(ctx, decls);
  movingDepths(ctx, decls);
  const sections = sectionTables(decls, error);
  const stacks = gates(decls, implicit, error);
  mixSelectors(ctx, decls);
  const implicitRoot = !decls.has(ROOT);
  // scale(name, tonic): the key and the table it declares, unnamed and not drawn
  for (const name of decls.keys()) if (name.startsWith('key:') || name.startsWith('scale:')) implicit.add(name);
  // a stepped braid of voices (&groove step=&bar*4 &bd ~ &hh [&bd,&hh]) plays them, and so do the unstepped
  // braids of voices it splices (drum motifs: &groove … &fill &fill[::-1]): each is a pattern of numbers read
  // through one kit of all their voices, in the order first written (that kit unnamed; the graph draws it as the piece's drum kit, the grooves reading it)
  const grooves = voiceGrooves(decls);
  if (grooves) {
    decls.set(VOICE_KIT, {
      name: VOICE_KIT,
      span: grooves.voices[0].span,
      over: null,
      shift: null,
      off: false,
      step: null,
      map: null,
      stride: null,
      bound: null,
      params: {},
      paramSpans: {},
      braid: {
        kind: 'list',
        tokens: grooves.voices.map((v) => ({ atom: { kind: 'ref', name: v.name, pick: null, shift: 0 }, repeat: 1, subdivide: 1, elongate: 1, span: v.span })),
      },
    });
    for (const [name, tokens] of grooves.cells)
      decls.set(name, { ...decls.get(name)!, over: { name: VOICE_KIT, pick: null, shift: 0, span: decls.get(name)!.span }, braid: { kind: 'list', tokens } });
    implicit.add(VOICE_KIT);
  }
  if (implicitRoot)
    decls.set(ROOT, {
      name: ROOT,
      span: IMPLICIT,
      over: null,
      shift: null,
      off: false,
      step: null,
      map: { kind: 'edo', period: 2, steps: null, span: IMPLICIT },
      stride: null,
      bound: null,
      params: {},
      paramSpans: {},
      braid: { kind: 'blank' },
    });
  const rootDecl = decls.get(ROOT)!;
  if (!isRootDecl(rootDecl)) error(`&${ROOT} is the default grid: give it only map=edo(n) and shift=`, rootDecl.span);

  // ---- over= chains: known, acyclic
  const overOk = new Map<string, boolean>();
  const checkOver = (name: string, seen: string[]): boolean => {
    if (overOk.has(name)) return overOk.get(name)!;
    const d = decls.get(name)!;
    const o = tableOf(d);
    let ok = true;
    if (o !== null) {
      if (!decls.has(o)) {
        unknownCell(o, d.over!.span);
        ok = false;
      } else if (seen.includes(o)) {
        error(`over= loops: ${[...seen.slice(seen.indexOf(o)), name, o].map((n) => '&' + n).join(' → ')}`, d.over?.span ?? d.span);
        ok = false;
      } else ok = checkOver(o, [...seen, name]);
    }
    overOk.set(name, ok);
    return ok;
  };
  for (const name of decls.keys()) checkOver(name, []);
  return { decls, implicit, implicitRoot, overOk, sections, stacks, ...(mainKey ? { mainKey } : {}) };
}

/**
 * A key's tonic read from a cell (#290, `scale(dorian, &tonic)`): the cell holds one note, a name (`&tonic D`) or a
 * pitch class (`&tonic 2`), and the key's shift is it. A stepped tonic (#301, `&tonic step=1m/8 D F`) holds a note a step,
 * held or repeated, and the key's shift is its first; it turns as the tonic steps (`shiftsAt`). A braid left free
 * (`&tonic free(D)`) is a tonic as any braid is. A tonic the text doesn't define is a hole, said as any unknown cell is;
 * one that holds anything else is an error.
 */
function tonics(ctx: Ctx, decls: Map<string, CellDecl>): void {
  for (const [name, d] of decls) {
    if (!d.tonic) continue;
    const t = decls.get(d.tonic.name);
    if (!t) {
      ctx.unknownCell(d.tonic.name, d.tonic.span);
      continue;
    }
    // (a fill not yet answered, a fragment's `&tonic fill()` compiled alone: what its code writes is its tonic, decision 085)
    if (t.fill && t.braid.kind === 'blank') continue;
    const tokens = t.braid.kind === 'list' ? t.braid.tokens : [];
    const notes = tokens.every((k) => k.subdivide === 1 && k.atom.kind === 'note' && Number.isInteger(k.atom.value)) ? tokens : [];
    const first = notes[0]?.atom;
    if (first?.kind !== 'note' || (!t.step && (notes.length !== 1 || notes[0]!.repeat !== 1))) {
      ctx.error(
        t.step
          ? `&${t.name} holds a key's tonic (scale(…, &${t.name})), stepped: write a note a step, a name or a pitch class (&${t.name} step=1m/8 D F)`
          : `&${t.name} holds a key's tonic (scale(…, &${t.name})): write one note, a name or a pitch class (&${t.name} D, &${t.name} 2), or step it (&${t.name} step=1m/8 D F)`,
        t.span,
      );
      continue;
    }
    decls.set(name, { ...d, shift: mod(first.value + first.alter, 12) });
  }
}

/**
 * A diatonic mode read from a cell (#363, `scale(&mode, &tonic)`): the cell holds one mode, a word (`&mode major`, `&mode
 * dorian`) or its phase (`&mode 5`), 0 the darkest (locrian) to 6 the brightest (lydian), and the scale's steps are that
 * mode's, the tonic fixed (`even(7, 12, phase)`); or its table (`&mode 0 2 3 5 7 8 10`, `&mode scan(2 1 2 2 1 2 2)`,
 * `modeTable`), any mode of the twelve. A mode the text doesn't define is a hole, said as any unknown cell is; one that
 * holds anything else is an error. A stepped mode, `&mode step=1m major dorian`, is read at each bar line (decision 093 §5);
 * one turned is not yet a form.
 */
function modes(ctx: Ctx, decls: Map<string, CellDecl>): void {
  for (const [name, d] of decls) {
    if (d.braid.kind !== 'scan' || !d.braid.mode) continue;
    const m = decls.get(d.braid.mode.name);
    if (!m) {
      ctx.unknownCell(d.braid.mode.name, d.braid.mode.span);
      continue;
    }
    // (a mode written as its table, decision 069 §6's keys, the owner's (a): its steps, `scan(2 1 2 2 1 2 2)` or
    // `0 2 3 5 7 8 10`, the tonic still the cell's; the core writes a key so, the mode out and the tonic a cell read)
    // (a fill not yet answered, a fragment's `&mode fill()` compiled alone: what its code writes is its mode, decision 085)
    if (m.fill && m.braid.kind === 'blank') continue;
    // (a turned table, `scale(&blues[<<1], &tonic)`, #942: the mode from that step, its intervals turned and the tonic
    // kept, as `[<<n]` turns any table; a pick reads one step, no table, and a stepped mode turned is not yet a form)
    const { pick, shift } = d.braid.mode;
    if (pick) {
      ctx.error(`scale(&${m.name}[…], …): a pick reads one step of a table, and a scale takes a whole one; write &${m.name}, or turn it (&${m.name}[<<1])`, d.braid.mode.span);
      continue;
    }
    if (shift && m.step) {
      ctx.error(
        `scale(&${m.name}[${shift < 0 ? '<<' : '>>'}${Math.abs(shift)}], …): a stepped mode is not yet turned; step its phase instead (&${m.name} step=1m …)`,
        d.braid.mode.span,
      );
      continue;
    }
    const turned = (steps: readonly number[]): number[] => {
      const k = mod(-shift, steps.length);
      return [...steps.slice(k), ...steps.slice(0, k)];
    };
    const table = !m.step ? modeTable(m) : null;
    if (table) {
      decls.set(name, { ...d, braid: { ...d.braid, steps: turned(table) } });
      continue;
    }
    if (m.step && m.braid.kind === 'list') {
      // (a stepped mode, its phase at each bar line: as scale(even(7, 12, &mode), …), which it is the sugar of, decision 093)
      const first = steppedPhase(ctx, d, m, 7, 12, d.braid.mode.span);
      if (first !== null)
        decls.set(name, { ...d, valueReads: [m.name], braid: { kind: 'scan', span: d.braid.span, steps: diatonicSteps(first), phaseCell: { name: m.name, k: 7, n: 12 } } });
      continue;
    }
    const tokens = m.braid.kind === 'list' ? m.braid.tokens : [];
    const atom = tokens.length === 1 && tokens[0]!.repeat === 1 && tokens[0]!.subdivide === 1 ? tokens[0]!.atom : null;
    const phase = atom?.kind === 'note' && !atom.pitched && atom.alter === 0 ? atom.value : null;
    if (m.step || phase === null || !Number.isInteger(phase) || phase < 0 || phase > 6) {
      ctx.error(
        m.step
          ? `&${m.name} holds a scale's mode (scale(&${m.name}, …)): a stepped mode is not yet a form; write one (&${m.name} dorian)`
          : `&${m.name} holds a scale's mode (scale(&${m.name}, …)): write one, a name, its phase from the darkest or its table (&${m.name} major, &${m.name} 3, &${m.name} 0 2 3 5 7 8 10)`,
        m.span,
      );
      continue;
    }
    decls.set(name, { ...d, valueReads: [m.name], braid: { ...d.braid, steps: turned(diatonicSteps(phase)) } });
  }
}

/**
 * A generator's value arguments read from cells (decision 101, after 093): `meter(&meter)` with `&meter "3/4"`,
 * `euclid(&k, 8)` with `&k 3`. Each cell is one value of the kind its argument takes, a number (088) or a text (a text
 * cell, `&meter "3/4"`), filled as the piece is built: its value is written into the call, and the call parsed again, so
 * the generator reads it as it reads the value written. A text read anywhere else (a braid's step, a cell's factor) is an
 * error that says where a text is read.
 *
 * A number argument may move at the generator's lap (decision 143, point 3; #51 frames 3 and 6): a cell stepped once
 * each time the line comes round, `&k step=cycle(&hits) 3 5 2` under `&hits step=16n euclid(&k, 16)`, its values
 * written or drawn (`seed=4 brown(16, .2, 2..9)`, keyed on the seed and the lap). The call is filled once a lap, lap i
 * with each moving cell's entry i, and the line is the alternation of the braids it gives, `<euclid(3,16) euclid(5,16)
 * euclid(2,16)>@16`: the mutation of a pattern, read where it acts. Its laps are the moving cells' lengths' least
 * common multiple. An argument that moves the braid's length (euclid's n) can't move at its lap: a lap is that length.
 */
function meters(ctx: Ctx, decls: Map<string, CellDecl>): void {
  for (const name of fillingOrder(decls)) {
    const d = decls.get(name)!;
    if (d.braid.kind !== 'list' || !d.braid.deferred) continue;
    const { generator, call, reads, at } = d.braid.deferred;
    let ok = true;
    // (each read's text, or, where it moves at the line's lap, its values, one a lap)
    const fixed = new Map<number, string>();
    const moving = new Map<number, readonly number[]>();
    for (const r of reads) {
      // (a number is the one built reader's, builtNumber: a cell that is one number, or a sum of numbers alone)
      if (r.kind === 'number') {
        const stepped = decls.get(r.ref.name);
        if (stepped?.step) {
          const values = lapValues(ctx, decls, name, generator, stepped, r.ref.span);
          if (values) moving.set(r.from, values);
          else ok = false;
          continue;
        }
        const got = builtNumber(ctx, decls, r.ref, `${generator}(…)'s number`);
        if (got) fixed.set(r.from, String(got.value));
        else ok = false;
        continue;
      }
      const c = decls.get(r.ref.name);
      if (!c) {
        ctx.unknownCell(r.ref.name, r.ref.span);
        ok = false;
        continue;
      }
      // (a fill not answered yet, a fragment read alone: its plugin answers it in a piece, #792)
      if (c.fill && c.braid.kind === 'blank') {
        ok = false;
        continue;
      }
      if (c.step || c.text === undefined) {
        ctx.error(`&${c.name} is read as ${generator}(…)'s text: a text cell, filled as the piece is built (&${c.name} "3/4")`, c.span);
        ok = false;
        continue;
      }
      fixed.set(r.from, JSON.stringify(c.text));
    }
    if (!ok) continue;
    // (the call with each read written in, lap's values for the moving ones; from the last, so each one's place stays where it was written)
    const fill = (lap: number) =>
      [...reads]
        .sort((x, y) => y.from - x.from)
        .reduce((t, r) => {
          const values = moving.get(r.from);
          return t.slice(0, r.from) + (values ? String(values[lap % values.length]!) : fixed.get(r.from)!) + t.slice(r.to);
        }, call);
    // (read where the call is written, so the braid's steps point at it)
    // (the call's own sliders, free(…) beside a cell read, as lap 0 reads them: placed where the call writes them)
    let frees: FreeSpec[] = [];
    const parsed = (text: string, lap: number): Braid => {
      const again = new LineScanner(text, at.line, at.col - 1);
      again.i = generator.length; // (at its '(', as a cell's line hands it over)
      const braid = parseGenerator(again, generator, 0);
      if (lap === 0) {
        const filledLength = (r: (typeof reads)[number]) => (moving.has(r.from) ? String(moving.get(r.from)![0]) : fixed.get(r.from)!).length;
        const written = (col: number) => col - reads.filter((r) => r.from < col - at.col).reduce((n, r) => n + filledLength(r) - (r.to - r.from), 0);
        frees = again.frees.map((f) => ({ ...f, span: { ...f.span, col: written(f.span.col) } }));
      }
      return braid;
    };
    const valueReads = [...(d.valueReads ?? []), ...reads.map((r) => r.ref.name)];
    const laps = [...moving.values()].reduce((m, v) => lcm(m, v.length), 1);
    let text = call;
    try {
      const braids: Braid[] = [];
      for (let lap = 0; lap < laps; lap++) braids.push(parsed((text = fill(lap)), lap));
      const braid = moving.size ? lapAlternation(ctx, d, generator, braids, at) : braids[0]!;
      if (braid) {
        decls.set(name, { ...d, valueReads, braid, ...(frees.length ? { frees: [...(d.frees ?? []), ...frees] } : {}) });
        // (its digits by name were made before it was filled: count what it writes now)
        for (const digit of ['step', 'hit'] as const) {
          const c = decls.get(digitCell(name, digit));
          if (c?.braid.kind === 'list' && braid.kind === 'list') decls.set(c.name, { ...c, braid: { ...c.braid, tokens: countedTokens(braid.tokens, digit) } });
        }
      }
    } catch (e) {
      if (!(e instanceof LineError)) throw e;
      ctx.error(`${call}, filled as ${text}: ${e.message}`, at);
    }
  }
  const texts = new Set([...decls.values()].flatMap((d) => (d.text !== undefined ? [d.name] : [])));
  if (!texts.size) return;
  const said = new Set<string>();
  const elsewhere = (name: string, span: Span) => {
    if (!texts.has(name) || said.has(`${name}@${span.line}:${span.col}`)) return;
    said.add(`${name}@${span.line}:${span.col}`);
    ctx.error(`&${name} is a text: a generator's argument reads it as the piece is built (meter(&${name})), nothing else`, span);
  };
  for (const d of decls.values()) {
    if (d.braid.kind === 'list') for (const t of d.braid.tokens) for (const l of leaves(t.atom)) if (l.kind === 'ref') elsewhere(l.name, t.span ?? d.span);
    for (const pc of Object.values(d.paramCells ?? {})) for (const f of pc.factors) elsewhere(f.name, f.span);
  }
}

/** The lines a generator's call is filled on, each after those its arguments read: a walk whose step is a cell (`brown(16, &amount)`) before the line it moves. */
function fillingOrder(decls: ReadonlyMap<string, CellDecl>): ReadonlySet<string> {
  const order = new Set<string>();
  const seen = new Set<string>();
  const visit = (name: string) => {
    const b = decls.get(name)?.braid;
    if (seen.has(name) || b?.kind !== 'list' || !b.deferred) return;
    seen.add(name);
    for (const r of b.deferred.reads) visit(r.ref.name);
    order.add(name);
  };
  for (const name of decls.keys()) visit(name);
  return order;
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
const lcm = (a: number, b: number) => (a / gcd(a, b)) * b;

/**
 * The values a generator's number argument takes, one a lap of the line `line` (decision 143, point 3): the cell's
 * entries where it is stepped once each time the line comes round (`step=cycle(&line)`), each a whole number (a repeat
 * `x!n` and a long step `x@n` n laps), or a noise's or a wave's values drawn and rounded (`seed=4 brown(16, .2, 2..9)`).
 * Null, said, for anything else.
 */
function lapValues(ctx: Ctx, decls: ReadonlyMap<string, CellDecl>, line: string, generator: string, c: CellDecl, at: Span): number[] | null {
  const step = c.step!;
  if (step.kind !== 'driven' || !step.cycle || step.driver.name !== line || step.ratio !== 1 || step.restart) {
    ctx.error(`&${c.name} moves ${generator}(…)'s argument: it moves at the line's lap, a step each time &${line} comes round (&${c.name} step=cycle(&${line}) 3 5)`, at);
    return null;
  }
  const b = c.braid;
  if (b.kind === 'noise' || b.kind === 'wave') return unitsOf(decls, c).map((u) => (u.atom.kind === 'note' ? Math.round(u.atom.value) : 0));
  const values: number[] = [];
  for (const t of b.kind === 'list' ? b.tokens : []) {
    const a = t.atom;
    if (a.kind !== 'note' || a.pitched || a.alter !== 0 || t.subdivide !== 1 || !Number.isInteger(t.elongate) || t.chance != null || t.chanceFrom || t.subdivideBy) {
      ctx.error(`&${c.name} moves ${generator}(…)'s argument at its lap: each entry one number, a lap each (&${c.name} step=cycle(&${line}) 3 5 2)`, t.span ?? c.span);
      return null;
    }
    for (let i = 0; i < Math.max(1, t.repeat) * t.elongate; i++) values.push(a.value);
  }
  if (!values.length) {
    ctx.error(`&${c.name} moves ${generator}(…)'s argument at its lap and holds no value: write one a lap (&${c.name} step=cycle(&${line}) 3 5)`, c.span);
    return null;
  }
  return values;
}

/**
 * A generator's braids, one a lap, as one line (decision 143, point 3): the alternation `<[lap 0] [lap 1] …>@L`, L the
 * steps of each, so each lap plays its own. Every lap is as long, or it is said: a lap is the braid's length.
 */
function lapAlternation(ctx: Ctx, d: CellDecl, generator: string, braids: readonly Braid[], at: Span): Braid | null {
  const laps: Token[][] = [];
  for (const b of braids) {
    if (b.kind === 'list' && !b.figure && !b.deferred) laps.push([...b.tokens]);
    else if (b.kind === 'noise' || b.kind === 'wave') laps.push(unitsOf(new Map(), { ...d, braid: b }).map((u) => ({ ...u, span: at })));
    else {
      ctx.error(`${generator}(…) can't move at its lap: what it writes is no list of steps`, at);
      return null;
    }
  }
  const length = (ts: readonly Token[]) => ts.reduce((n, t) => n + Math.max(1, t.repeat) * t.elongate, 0);
  const lengths = laps.map(length);
  if (lengths.some((n) => n !== lengths[0])) {
    ctx.error(
      `${generator}(…)'s argument moves its length (${[...new Set(lengths)].join(', ')} steps): a lap is that length, so it can't move at its lap; move the others (euclid's k and shift)`,
      at,
    );
    return null;
  }
  if (laps.length === 1) return braids[0]!;
  const one = (tokens: Token[]): Token => ({ atom: { kind: 'seq', layers: [tokens] }, repeat: 1, subdivide: 1, elongate: 1, span: at });
  const alternation: Token = { atom: { kind: 'seq', layers: [laps.map(one)], mode: 'alt' }, repeat: 1, subdivide: 1, elongate: lengths[0]!, span: at };
  return { kind: 'list', tokens: [alternation], span: at } as Braid;
}

/**
 * `even(k, n, phase)` with arguments read from cells (decision 093, #531): each a cell that is one number (088), filled
 * as the piece is built, so `even(7, 12, &mode)` with `&mode 3` is `even(7, 12, 3)`. A diatonic mode's name (`&mode
 * dorian`) is its phase where the necklace is the diatonic, even(7, 12), and an error elsewhere: the language names no
 * other necklace's modes. A stepped cell is not yet a form (its phase at each bar line is the next rung, 081's rule);
 * anything else is an error that says what is read.
 */
function evens(ctx: Ctx, decls: Map<string, CellDecl>): void {
  for (const [name, d] of decls) {
    if (d.braid.kind !== 'scan' || !d.braid.even) continue;
    const { even, span } = d.braid;
    // (the cells it reads by value: its arguments that are cells, left no reference once the steps are set)
    const readCells = [even.k, even.n, even.phase].flatMap((x) => (typeof x === 'number' ? [] : [x.name]));
    const read = (x: number | Ref, what: 'k' | 'n' | 'phase'): { value: number; word: boolean; at: Span } | null => {
      if (typeof x === 'number') return { value: x, word: false, at: span };
      const got = builtNumber(ctx, decls, x, `even(…)'s ${what}`);
      if (!got) return null;
      const t = got.cell.braid.kind === 'list' ? got.cell.braid.tokens[0]?.atom : null;
      return { value: got.value, word: t?.kind === 'note' && t.mode === true, at: x.span };
    };
    // (a stepped phase, the next rung (#531, 081's rule): its phase in force at each bar line, the scale and its key turned to it)
    const steppedCell = typeof even.phase !== 'number' ? decls.get(even.phase.name) : undefined;
    if (steppedCell?.step) {
      const [k, n] = [read(even.k, 'k'), read(even.n, 'n')];
      if (!k || !n) continue;
      const first = steppedPhase(ctx, d, steppedCell, k.value, n.value, (even.phase as Ref).span);
      if (first !== null)
        decls.set(name, {
          ...d,
          valueReads: readCells,
          braid: { kind: 'scan', span, steps: evenSteps(k.value, n.value, first), phaseCell: { name: steppedCell.name, k: k.value, n: n.value } },
        });
      continue;
    }
    const [k, n, phase] = [read(even.k, 'k'), read(even.n, 'n'), read(even.phase, 'phase')];
    if (!k || !n || !phase) continue;
    const word = [k, n].find((a) => a.word) ?? (phase.word && !(k.value === 7 && n.value === 12) ? phase : null);
    if (word) {
      ctx.error(
        word === phase
          ? `even(${k.value}, ${n.value}, …): a mode's name is a phase of the diatonic, even(7, 12); here write its number (${phase.value})`
          : `even(…): a mode's name is a phase, not a size; write a number`,
        word.at,
      );
      continue;
    }
    const problem = evenProblem(k.value, n.value, phase.value);
    if (problem) {
      ctx.error(problem, span);
      continue;
    }
    decls.set(name, { ...d, valueReads: readCells, braid: { kind: 'scan', span, steps: evenSteps(k.value, n.value, phase.value) } });
  }
}

/**
 * A scale's phase read from a stepped cell (#531's second rung, decision 093 §5): each step a phase of the necklace, a
 * number from 0 to k − 1 or, of the diatonic even(7, 12), a mode's name; read at each bar line and held through the bar
 * (081's rule), the scale turned to the mode in force and its key turned back so the tonic stays (`shiftsAt`). Only in a
 * key, `scale(even(k, 12, &mode), …)` or `scale(&mode, …)`: a necklace over the twelve, whose modes are each other turned.
 * The first step's phase, or null where it said why not.
 */
function steppedPhase(ctx: Ctx, d: CellDecl, c: CellDecl, k: number, n: number, at: Span): number | null {
  if (!d.over?.name.startsWith(SCALE_KEY) || n !== 12) {
    ctx.error(
      n !== 12
        ? `&${c.name} steps even(${k}, ${n}, …)'s phase: a stepped phase is a key's, a necklace over the twelve (even(k, 12, &${c.name}))`
        : `&${c.name} steps even(…)'s phase: a stepped phase is read in a key, scale(even(${k}, ${n}, &${c.name}), &tonic)`,
      at,
    );
    return null;
  }
  const atoms = c.braid.kind === 'list' ? c.braid.tokens.flatMap((t) => leaves(t.atom)) : [];
  const phases: number[] = [];
  for (const a of atoms) {
    if (a.kind === 'rest') continue;
    const problem =
      a.kind !== 'note' || a.pitched || a.alter !== 0 || !Number.isInteger(a.value)
        ? `&${c.name} steps a scale's phase: each step a number from 0 to ${k - 1}${k === 7 ? ' or a mode by name' : ''} (&${c.name} step=1m 3 5)`
        : a.mode && k !== 7
          ? `even(${k}, ${n}, &${c.name}): a mode's name is a phase of the diatonic, even(7, 12); here write its number (${a.value})`
          : evenProblem(k, n, a.value);
    if (problem) {
      ctx.error(problem, c.span);
      return null;
    }
    phases.push((a as { value: number }).value);
  }
  if (!phases.length) {
    ctx.error(`&${c.name} steps a scale's phase and holds none: write one a step (&${c.name} step=1m 3 5)`, c.span);
    return null;
  }
  return phases[0]!;
}

/**
 * A mode written as its table: a scan's steps, or a list of two or more whole numbers from 0, rising, under 12 (the octave
 * closes it: `0 2 3 5 7 8 10` is the steps 2 1 2 2 1 2 2). Null for anything else (a word, a phase, which `modes` reads).
 */
function modeTable(m: CellDecl): number[] | null {
  if (m.braid.kind === 'scan' && !m.braid.mode) return m.braid.steps.every((x) => x > 0) && m.braid.steps.reduce((a, b) => a + b, 0) === 12 ? [...m.braid.steps] : null;
  if (m.braid.kind !== 'list' || m.braid.tokens.length < 2) return null;
  const values: number[] = [];
  for (const t of m.braid.tokens) {
    const a = t.atom;
    if (a.kind !== 'note' || a.pitched || t.repeat !== 1 || t.subdivide !== 1 || t.elongate !== 1) return null;
    values.push(a.value + a.alter);
  }
  if (values[0] !== 0 || values.some((v, i) => !Number.isInteger(v) || v >= 12 || (i > 0 && v <= values[i - 1]!))) return null;
  return values.map((v, i) => (values[i + 1] ?? 12) - v);
}

/**
 * A meter's swing read from a cell (#308): `&bar meter("4/4") step=&tempo swing=&swing` with `&swing swing=8n:2/3`, a cell
 * that is a swing alone (no braid, no step, nothing but its `swing=`), as `step=&tempo` reads a cell that is a rate alone.
 * The meter swings as if the swing were written on it, every form of one (a fraction, `free(…)`, several levels),
 * so a fragment can leave its swing to the text that uses it, or give its own as a helper the text overrides by naming it.
 * Anything else read there is an error.
 */
function swings(ctx: Ctx, decls: Map<string, CellDecl>): void {
  for (const [name, d] of decls) {
    const pc = d.paramCells?.swing;
    if (!pc) continue;
    const [ref] = pc.factors;
    const t = ref && decls.get(ref.name);
    const { swing: _, ...cells } = d.paramCells!;
    // (said once, here: the meter left unswung, so nothing after says it again)
    const unswung = () => decls.set(name, { ...d, paramCells: cells });
    if (pc.factors.length !== 1 || pc.range || ref!.pick || ref!.shift) {
      ctx.error(`swing= reads one cell, a swing alone: swing=&swing, with &swing swing=8n:2/3`, pc.span);
      unswung();
      continue;
    }
    if (!t) {
      ctx.unknownCell(ref!.name, ref!.span);
      unswung();
      continue;
    }
    const alone =
      t.braid.kind === 'blank' && !t.step && !t.over && !t.map && typeof t.params.swing === 'number' && Object.keys(t.params).every((k) => k === 'swing' || k === 'label');
    if (!alone) {
      ctx.error(`&${t.name} holds a meter's swing (swing=&${t.name}): write a swing alone, &${t.name} swing=8n:2/3`, t.span);
      unswung();
      continue;
    }
    decls.set(name, {
      ...d,
      params: { ...d.params, swing: t.params.swing },
      paramSpans: { ...d.paramSpans, swing: pc.span },
      paramCells: cells,
      ...(t.swing ? { swing: t.swing } : {}),
      ...(t.swingMoves ? { swingMoves: t.swingMoves } : {}),
      swingFrom: ref!,
    });
  }
}

/**
 * A swing's share moved by cells (decision 081, `swing=8n:&lean`, `swing=8n:.5...75 * &k`): its cells are known, a range's
 * ends and a bare cell's values are shares, 0 to 1, and the share held where there is no time (the meter's drawing,
 * `params.swing`, a clock read with no plan) is the one its cells give at the start (each its first value: decision 130),
 * or a bare cell's first value.
 */
function movingSwings(ctx: Ctx, decls: Map<string, CellDecl>): void {
  for (const [name, d] of decls) {
    const mv = d.swingMoves;
    if (!mv) continue;
    for (const f of mv.factors) if (!decls.has(f.name)) ctx.unknownCell(f.name, f.span);
    if (mv.range) {
      if (!mv.range.every((x) => x >= 0 && x <= 1)) {
        ctx.error(`swing=${mv.level}:${mv.range[0]}..${mv.range[1]}: a share's range lies within 0..1 — swing=${mv.level}:.5...75 * &k`, mv.span);
        continue;
      }
      // (the share its cells give at the start, each its first value, as a moved rate holds: decision 130)
      const share = firstsOf(decls, mv.factors);
      if (share === null) continue;
      const held = mv.range[0] + (mv.range[1] - mv.range[0]) * share;
      decls.set(name, { ...d, params: { ...d.params, swing: held }, swing: (d.swing ?? []).map((l) => (l.level === mv.level ? { ...l, share: held } : l)) });
      continue;
    }
    const cell = decls.get(mv.factors[0]!.name);
    const values =
      cell?.braid.kind === 'list'
        ? cell.braid.tokens.flatMap((t) => leaves(t.atom)).flatMap((a) => (a.kind === 'note' ? [a.value + a.alter] : a.kind === 'chord' ? a.notes : []))
        : [];
    const bad = values.find((v) => !(v >= 0 && v <= 1));
    if (bad !== undefined) ctx.error(`swing=${mv.level}:&${cell!.name}: a share is 0 to 1, and &${cell!.name} holds ${bad}`, mv.span);
    const held = values[0];
    if (held === undefined || bad !== undefined) continue;
    decls.set(name, { ...d, params: { ...d.params, swing: held }, swing: (d.swing ?? []).map((l) => (l.level === mv.level ? { ...l, share: held } : l)) });
  }
}

/** A meter's rate moved by cells (#1102, `step=60..140bpm * &take`): its cells are known. */
function movingRates(ctx: Ctx, decls: Map<string, CellDecl>): void {
  for (const [name, d] of decls) {
    const st = d.step;
    const mv = st?.kind === 'rate' ? st.moves : undefined;
    if (!mv?.range || st?.kind !== 'rate') continue;
    for (const f of mv.factors) if (!decls.has(f.name)) ctx.unknownCell(f.name, f.span);
    // (the rate held where there is no time is the one its cells give at the start, each its first value: a delay written
    // as a note value is the piece's from its first note, as a take's text is the piece's until its first move)
    const share = firstsOf(decls, mv.factors);
    if (share === null) continue;
    const held = mv.range[0] + (mv.range[1] - mv.range[0]) * share;
    if (held > 0) decls.set(name, { ...d, step: { ...st, perSecond: rateIn(held, mv.unit) } });
  }
}

/** The product of the first values of a range's cells, its share where there is no time (decision 130); null where one has none. */
function firstsOf(decls: Map<string, CellDecl>, factors: readonly { readonly name: string }[]): number | null {
  let share = 1;
  for (const f of factors) {
    const cell = decls.get(f.name);
    const first = cell?.braid.kind === 'list' ? cell.braid.tokens.flatMap((t) => leaves(t.atom)).find((a) => a.kind === 'note') : undefined;
    if (first?.kind !== 'note') return null;
    share *= first.value + first.alter;
  }
  return share;
}

/**
 * A bend's depth moved by cells (decision 081, `bend=4n:&rubato:&k`, `bend=4n:&rubato:0..1 * &k`): its cells are known,
 * and the depth held where there is no time is a range's first end, as the parser set it, or a bare cell's first value.
 * Any depth is one (its table's ratios raised to it), so none is out of range.
 */
function movingDepths(ctx: Ctx, decls: Map<string, CellDecl>): void {
  for (const [name, d] of decls) {
    const mv = d.bend?.depthMoves;
    if (!mv) continue;
    for (const f of mv.factors) if (!decls.has(f.name)) ctx.unknownCell(f.name, f.span);
    if (mv.range) continue;
    const cell = decls.get(mv.factors[0]!.name);
    const first = cell?.braid.kind === 'list' ? cell.braid.tokens.flatMap((t) => leaves(t.atom)).find((a) => a.kind === 'note') : undefined;
    if (first?.kind === 'note') decls.set(name, { ...d, bend: { ...d.bend!, depth: first.value + first.alter } });
  }
}

/**
 * The piece's main key: the first cell in the text whose own braid is `scale(…)` (`&key scale(dorian, D)`), not an unnamed
 * one or a copy (`base=`). A host that shows a key, and Normalise's interface name `&key`, read it.
 */
function mainKeyOf(decls: ReadonlyMap<string, CellDecl>): string | null {
  return [...decls.values()].find((d) => !d.lambda && !d.base && d.over?.name.startsWith(SCALE_KEY))?.name ?? null;
}

/** The kit that grooves and their motifs read: every voice they name. */
export const VOICE_KIT = 'kit:voices';

/**
 * Grooves: stepped cells whose steps are voices, rests, chords of voices and drum motifs; drum motifs:
 * unstepped cells of the same, spliced by a groove (and read through nothing: a braid of voices read
 * with over= is a kit, by number). Their voices in the order first written, and each one's steps as
 * numbers into them — or null when the piece has none.
 */
export function voiceGrooves(decls: ReadonlyMap<string, CellDecl>): { voices: Ref[]; cells: Map<string, Token[]> } | null {
  const sounds = (d: CellDecl | undefined) => makesVoice(d);
  const isVoiceDecl = (n: string) => sounds(decls.get(n));
  const plain = (r: { pick: unknown; shift: number; transpose?: number; degree?: number; values?: unknown; voicing?: unknown }) =>
    !r.pick && !r.shift && !r.transpose && !r.degree && !r.values && !r.voicing;
  const asTable = new Set([...decls.values()].flatMap((d) => (d.over ? [d.over.name] : [])));
  // what a cell may hold to be a groove or a motif: rests, voices, chords of voices, and references to motifs; 'voiced'
  // where it strikes a voice, 'silent' where it holds rests alone (a bar of rest, spliced: #342), else false
  const shape = (d: CellDecl | undefined, seen: readonly string[]): 'voiced' | 'silent' | false => {
    // (no deeper than a splice may go: past that it is an error of its own, and no groove)
    if (!d || d.over || d.map || sounds(d) || d.braid.kind !== 'list' || d.braid.tokens.length === 0 || seen.length > MAX_SPLICE_DEPTH || seen.includes(d.name)) return false;
    let voiced = false;
    // (a subsequence of them too: &bd [&hh &hh], its steps each one of these)
    for (const a of d.braid.tokens.flatMap((t) => leaves(t.atom))) {
      if (a.kind === 'rest') continue;
      if (a.kind === 'ref' && isVoiceDecl(a.name) && plain(a)) voiced = true;
      else if (a.kind === 'ref' && !a.shift && !a.transpose && !a.values && !a.voicing) {
        const m = motif(a.name, [...seen, d.name]);
        if (!m) return false;
        if (m === 'voiced') voiced = true;
      } else if (a.kind === 'mix' && a.exprs.every((e) => e.k === 'ref' && isVoiceDecl(e.ref.name) && plain(e.ref))) voiced = true;
      else return false;
    }
    return voiced ? 'voiced' : 'silent';
  };
  const motifs = new Map<string, 'voiced' | 'silent' | false>();
  // (a drum motif: a cell of voices a groove splices, stepped or not, decision 097: a splice plays what the cell spliced
  // is, in its step, a line of hits its hits, #318; and a cell of rests alone, its rests, #342)
  const motif = (name: string, seen: readonly string[]): 'voiced' | 'silent' | false => {
    if (motifs.has(name)) return motifs.get(name)!;
    const d = decls.get(name);
    // (one chord of voices and nothing else is a mix: &organ [&a, &b])
    const mix = d?.braid.kind === 'list' && d.braid.tokens.length === 1 && d.braid.tokens[0].atom.kind === 'mix';
    const is = !!d && !mix && !asTable.has(name) ? shape(d, seen) : false;
    // (only a settled answer is kept: one cut short by a loop or the depth may differ from elsewhere)
    if (seen.length === 0 || is) motifs.set(name, is);
    return is;
  };
  // (a groove strikes a voice: a stepped line of rests alone stays what it was, a line of nothing)
  const grooves = [...decls.values()].filter((d) => d.step && shape(d, []) === 'voiced');
  if (!grooves.length) return null;
  const voices: Ref[] = [];
  const index = (name: string, span: Ref['span']) => {
    const i = voices.findIndex((v) => v.name === name);
    return i >= 0 ? i : voices.push({ name, pick: null, shift: 0, span }) - 1;
  };
  const cells = new Map<string, Token[]>();
  const rewrite = (d: CellDecl) => {
    if (cells.has(d.name) || d.braid.kind !== 'list') return;
    cells.set(d.name, []);
    const step = (t: Token): Token => {
      const a = t.atom;
      let atom: Atom = a;
      if (a.kind === 'ref' && isVoiceDecl(a.name)) atom = { kind: 'note', value: index(a.name, t.span), alter: 0 };
      else if (a.kind === 'ref') rewrite(decls.get(a.name)!);
      else if (a.kind === 'mix') {
        const refs = a.exprs as readonly { ref: Ref; level?: number }[];
        const notes = refs.map((e) => index(e.ref.name, t.span));
        // (a drum's own gain in the chord, [&bd, &hh:0:.4])
        const levels = refs.some((e) => e.level !== undefined) ? refs.map((e) => e.level ?? 1) : undefined;
        atom = { kind: 'chord', notes, alters: notes.map(() => 0), ...(levels ? { levels } : {}) };
      } else if (a.kind === 'seq') atom = { ...a, layers: a.layers.map((l) => l.map(step)) };
      return { ...t, atom };
    };
    const tokens = d.braid.tokens.map(step);
    cells.set(d.name, tokens);
  };
  for (const d of [...decls.values()]) if (grooves.includes(d)) rewrite(d);
  return { voices, cells };
}

/**
 * Gates (#234, the gate node; decision 023): a named junction. `&leadOut play=&tune level=&accent*&duck*.4 [&lead, &bell]`
 * plays its receivers with each note of `play=`, at its level: the product of its level cells and numbers. Its braid
 * reads as any braid of voices reads: a chord of voices (`[&lead, &bell]`) plays all of them, one voice (or a kit)
 * plays that, several bare voices (`&lead &bell`) are a kit the notes pick from. Exactly the product
 * `&leadOut [&tune * &accent * &duck * &lead * .4, …]`, which is what it is read as (one product per receiver), so it
 * sounds, routes and draws as that named mix does; the product stays its anonymous form.
 *
 * The gate's spec is `CellDecl.gate`, and the parameters it was written with are taken off the cell (a gate's play= is no
 * tape's read head).
 *
 * A gate transposes what it plays (decision 058): `play=&tune^$-12` (grid steps) and `play=&tune^2` (degrees) read an
 * implicit cell `&tune^$-12`, which plays &tune as a braid splicing `&tune^$-12` does.
 */
function gates(decls: Map<string, CellDecl>, implicit: Set<string>, error: Ctx['error']): Set<string> {
  const stacks = new Set<string>();
  const ref = (name: string, span: Span): Expr => ({ k: 'ref', ref: { name, pick: null, shift: 0, span } });
  // (the lines that name their own voices, read before any gate is rewritten: a gate's line is no groove)
  const grooves = voiceGrooves(decls);
  for (const d of [...decls.values()]) {
    const p = d.params;
    const tokens = d.braid.kind === 'list' ? d.braid.tokens : [];
    // play= on a cell with a braid is a gate (a read head has none)
    const notes = typeof p.play === 'string' && tokens.length ? p.play : null;
    if (notes === null) continue;
    // (gain= is a voice's alone: a gate's level is level=, #782)
    if (p.gain !== undefined) error(`gain= on a gate: a gate's level is level= (&${d.name} play=&${notes} level=${p.gain} …); gain= is a voice's own`, d.paramSpans.gain ?? d.span);
    const port = 'play';
    const notesSpan = d.paramSpans[port] ?? d.span;
    const move = d.playMove;
    // what it plays: a chord of voices (all), one voice or kit, or several bare voices (a kit)
    const plain = (a: Atom) => a.kind === 'ref' && !a.pick && !a.shift && !a.transpose && !a.values && !a.voicing;
    const chord = tokens.length === 1 && tokens[0].atom.kind === 'mix' && tokens[0].atom.exprs.every((e) => e.k === 'ref' && !e.ref.pick) ? tokens[0].atom.exprs : null;
    const bare = tokens.every((t) => plain(t.atom) && t.repeat === 1 && t.subdivide === 1 && t.elongate === 1);
    if (!chord && !bare) {
      error(
        `&${d.name} is a gate (${port}=): its braid is what it plays: a voice, a kit, a chord of voices [&lead, &bell], or voices to pick from (&${d.name} ${port}=&${notes} &lead)`,
        d.span,
      );
      continue;
    }
    const named = chord
      ? chord.flatMap((e) => (e.k === 'ref' ? [{ name: e.ref.name, span: e.ref.span }] : []))
      : tokens.flatMap((t) => (t.atom.kind === 'ref' ? [{ name: t.atom.name, span: t.span }] : []));
    // (several bare voices, written the new way: a kit of them, which the notes pick from)
    let played = named;
    if (!chord && named.length > 1) {
      const kit = `${d.name}:kit`;
      decls.set(kit, {
        name: kit,
        span: d.span,
        over: null,
        shift: null,
        off: false,
        step: null,
        map: null,
        stride: null,
        bound: null,
        params: {},
        paramSpans: {},
        braid: d.braid,
      });
      implicit.add(kit);
      played = [{ name: kit, span: d.span }];
    }
    // its level: level=&a*&b*.4 (cells and a gain)
    const levels = (d.paramCells?.level?.factors ?? []).map((f) => ({ name: f.name, port: 'level', span: f.span }));
    const gain = typeof p.level === 'number' ? p.level : 1;
    const gainSpan = d.paramSpans.level ?? d.span;
    // (moved: a copy of the notes that splices them moved, &tune^$-12 or &tune^2, as a braid plays them; it takes their
    // table, clock and laps, their turn in the splice, and is off when they are)
    const moved = (line: string, span: Span): string => {
      const of = decls.get(line);
      if (!move || !of) return line;
      // (named as written, so an output's id reads its part: lead:tune^$-12:…; two gates moving it alike share it)
      const plays = `${line}${refLabel({ pick: null, shift: 0, ...move })}`;
      const stub: CellDecl = {
        name: plays,
        span: d.span,
        over: null,
        shift: null,
        off: false,
        step: null,
        map: null,
        stride: null,
        bound: null,
        params: {},
        paramSpans: {},
        braid: { kind: 'blank' },
      };
      const splice: Atom = {
        kind: 'ref',
        name: line,
        pick: null,
        shift: 0,
        ...(move.transpose ? { transpose: move.transpose } : {}),
        ...(move.degree ? { values: { mul: 1, add: move.degree } } : {}),
      };
      if (!decls.has(plays))
        decls.set(plays, {
          ...overdub(stub, of, { name: line, pick: null, shift: 0, span }, (m) => error(m, span)),
          shift: null,
          laps: of.laps ?? null,
          braid: { kind: 'list', tokens: [{ atom: splice, repeat: 1, subdivide: 1, elongate: 1, span }] },
        });
      implicit.add(plays);
      return plays;
    };
    // what it plays: one line, or a stack of lines (#287: &drumlines [&kick, &backbeat, &hat]), each played as if it were
    // the gate's play= alone, so each keeps its own name in what sounds (kit:voices:kick:…, the feel's role)
    const stack = stackOf(decls, decls.get(notes), error);
    if (stack) stacks.add(notes);
    const lines = (stack ?? [{ line: { name: notes, pick: null, shift: 0, span: notesSpan }, by: [] as Expr[] }]).map(({ line, by }) => ({
      line: line.name,
      plays: moved(line.name, line.span),
      ref: line,
      by,
      span: line.span,
    }));
    // (a line that names its own voices, a groove: its sound is those voices, which the kit it is played on must hold)
    const grooveVoices = (line: string) => (grooves?.cells.has(line) ? voicesIn(decls, line) : null);
    const exprs: Expr[] = lines.flatMap((l) => {
      const of = decls.get(l.line);
      const voices = grooveVoices(l.line);
      return played.map((r): Expr => {
        const members = kitMembers(decls.get(r.name));
        const missing = voices && members ? voices.filter((v) => !members.includes(v)) : [];
        if (missing.length) error(`&${l.line} plays ${missing.map((v) => '&' + v).join(', ')}, which &${r.name} doesn't hold: a kit's lines play its own voices`, l.span);
        return {
          k: 'prod',
          span: r.span,
          factors: [
            { k: 'ref', ref: { ...l.ref, name: l.plays } },
            ...l.by,
            ...levels.map((x) => ref(x.name, x.span)),
            // (notes read through the kit it plays are its sound already: &drums over=&kit, then &out play=&drums &kit;
            // and so are a groove's, its voices the kit's: &kick &bd ~ &bd, then &drums play=&kick &kit)
            ...(of?.over?.name === r.name || (voices && members) ? [] : [ref(r.name, r.span)]),
            ...(gain !== 1 ? [{ k: 'num', value: gain, span: gainSpan } as Expr] : []),
          ],
        };
      });
    });
    // (the parameters it was written with are the gate's now: none is a tape's, a sound card's or a voice's)
    const params = Object.fromEntries(Object.entries(p).filter(([k]) => !['play', 'trigger', 'velocity', 'gate', 'gain', 'level'].includes(k)));
    const paramCells = Object.fromEntries(Object.entries(d.paramCells ?? {}).filter(([k]) => k !== 'level'));
    decls.set(d.name, {
      ...d,
      params,
      paramCells,
      gate: {
        notes,
        ...(move ? { move } : {}),
        plays: lines[0].plays,
        ...(stack ? { lines: lines.map(({ line, plays }) => ({ line, plays })) } : {}),
        port,
        levels: levels.map(({ name, port }) => ({ name, port })),
        gain,
        receivers: named.map((r) => r.name),
      },
      braid: { kind: 'list', tokens: [{ atom: { kind: 'mix', exprs, gate: d.name }, repeat: 1, subdivide: 1, elongate: 1, span: d.span }] },
    });
  }
  // (a stack a gate plays is its part, not a sound: mixed or sent itself it would sound nothing, so say who plays it)
  const playedBy = new Map([...decls.values()].flatMap((d) => (d.gate?.lines ? [[d.gate.notes, d.name] as const] : [])));
  const refsIn = (e: Expr): Ref[] =>
    e.k === 'ref'
      ? [e.ref]
      : e.k === 'sum'
        ? e.items.flatMap((x) => refsIn(x.e))
        : e.k === 'prod'
          ? e.factors.flatMap(refsIn)
          : e.k === 'cmp'
            ? [...refsIn(e.a), ...refsIn(e.b)]
            : [];
  for (const d of decls.values()) {
    if (d.gate || d.braid.kind !== 'list') continue;
    for (const a of d.braid.tokens.flatMap((t) => leaves(t.atom))) {
      const refs = a.kind === 'ref' ? [{ name: a.name, span: d.span }] : a.kind === 'mix' ? a.exprs.flatMap(refsIn) : [];
      for (const r of refs)
        if (playedBy.has(r.name)) error(`&${r.name} is the part &${playedBy.get(r.name)} plays, a stack of lines and no sound: mix or send &${playedBy.get(r.name)}`, r.span);
    }
  }
  return stacks;
}

/**
 * A stack of lines: one chord and nothing else (`&drumlines [&kick, &hat[<<2], &euclid * &euclidLevel, &clave * .5]`), each
 * member a line, the factor that isn't a level (wherever it is written: #687, I4), times its levels: level cells and numbers, which scale its notes as in a mix. Null for
 * anything else; a member that multiplies by a sound (a voice, a mix, a gate) is said once, here.
 */
function stackOf(decls: ReadonlyMap<string, CellDecl>, d: CellDecl | undefined, error: Ctx['error']): { line: Ref; by: Expr[] }[] | null {
  if (!d || d.map || d.gate || Object.keys(d.params).some((k) => !PLAYED_AS.has(k)) || d.braid.kind !== 'list' || d.braid.tokens.length !== 1) return null;
  const a = d.braid.tokens[0].atom;
  if (a.kind !== 'mix' || a.gate || !a.exprs.length) return null;
  // (a level is a number or a cell that is one by its own line, map=amp, map=db or ramp: decision 006, I4)
  // (or a voiceless mix of them, a value sum, decision 079: metric_accent's levels since #1248)
  const level = (f: Expr) => f.k === 'num' || (f.k === 'ref' && (['amp', 'db', 'lin'].includes(decls.get(f.ref.name)?.map?.kind ?? '') || valueSumOf(f.ref.name, decls) !== null));
  const member = (e: Expr): { line: Ref; by: Expr[] } | null => {
    if (e.k === 'ref') return 'level' in e && e.level !== undefined ? null : { line: e.ref, by: [] };
    if (e.k !== 'prod') return null;
    // (the line is the factor that isn't a level, wherever it is written, as a mix finds its voice: #687; with none or
    // several, the first; its levels the rest, numbers and plain references)
    const lines = e.factors.filter((f) => !level(f));
    const line = lines.length === 1 ? lines[0]! : e.factors[0]!;
    const by = e.factors.filter((f) => f !== line);
    if (line.k !== 'ref' || !by.every((f) => f.k === 'num' || (f.k === 'ref' && !f.ref.pick && !f.ref.shift))) return null;
    return { line: line.ref, by };
  };
  const members = a.exprs.map(member);
  if (!members.every((m) => m !== null)) return null;
  // (a level is no sound: a voice, a mix or a gate beside a line would make the member a sound, not a line)
  const sound = (n: string) => {
    const x = decls.get(n);
    return !!x && (!!x.gate || makesVoice(x) || (x.braid.kind === 'list' && x.braid.tokens.length === 1 && x.braid.tokens[0].atom.kind === 'mix' && valueSumOf(n, decls) === null));
  };
  // (said here, and left out of what the gate plays, so the product isn't refused again as two sounds)
  return (members as { line: Ref; by: Expr[] }[]).map((m) => ({
    line: m.line,
    by: m.by.filter((f) => {
      if (f.k !== 'ref' || !sound(f.ref.name)) return true;
      error(`&${d.name} is a stack of lines, each times its levels: &${f.ref.name} is a sound, not a level (a cell with map=amp, map=db or ramp, or a number)`, f.ref.span);
      return false;
    }),
  }));
}

/** A kit's members (`&kit &bd &sd &hh`: a braid of names, each a voice), or null for anything else. */
function kitMembers(d: CellDecl | undefined): string[] | null {
  if (!d || d.map || d.gate || d.braid.kind !== 'list' || !d.braid.tokens.length) return null;
  const names = d.braid.tokens.flatMap((t) => (t.atom.kind === 'ref' ? [t.atom.name] : []));
  return names.length === d.braid.tokens.length ? names : null;
}

/** The voices a groove names, its drum motifs' followed. */
function voicesIn(decls: ReadonlyMap<string, CellDecl>, name: string, seen: readonly string[] = []): string[] {
  const d = decls.get(name);
  if (!d || seen.includes(name) || d.braid.kind !== 'list') return [];
  const sounds = (n: string) => makesVoice(decls.get(n));
  const out = new Set<string>();
  for (const a of d.braid.tokens.flatMap((t) => leaves(t.atom))) {
    const refs = a.kind === 'ref' ? [a.name] : a.kind === 'mix' ? a.exprs.flatMap((e) => (e.k === 'ref' ? [e.ref.name] : [])) : [];
    for (const r of refs) for (const v of sounds(r) ? [r] : voicesIn(decls, r, [...seen, name])) out.add(v);
  }
  return [...out];
}

/**
 * A selector reading a table of mixes (the form before decision 016) is an error, said once here: the selector is then
 * broken, so where its sound is used (`&out &song`, `[&song * .8]`) says nothing more (context.ts: `broken`).
 */
function mixSelectors(ctx: Ctx, decls: ReadonlyMap<string, CellDecl>): void {
  // (a gate is a performer, not a mix: a table of them is a band, decision 061)
  const isMix = (d: CellDecl | undefined) =>
    !!d &&
    !d.gate &&
    d.map?.kind !== 'sample' &&
    d.map?.kind !== 'midi' &&
    d.braid.kind === 'list' &&
    d.braid.tokens.length === 1 &&
    d.braid.tokens[0].atom.kind === 'mix' &&
    valueSumOf(d.name, decls) === null;
  for (const d of decls.values()) {
    const t = d.over ? decls.get(d.over.name) : undefined;
    if (!t || t.braid.kind !== 'list' || !t.braid.tokens.length || !t.braid.tokens.every((x) => x.atom.kind === 'ref' && isMix(decls.get(x.atom.name)))) continue;
    ctx.error(
      `A selector switches sections (decision 016): &${d.name} over=&${t.name} reads mixes. Write &${t.name} step=4n with a section per part (&${t.name} step=4n &keysBar &drumBar), step each part's cells by its section (step=&keysBar), and play the parts straight into the sound card`,
      d.over!.span,
    );
    ctx.broken.add(d.name);
  }
}

/**
 * Tables of sections (decision 016): a stepped cell whose steps are plain names, each one either not declared, declared
 * bare (a line of attributes only, no steps and no clock: `&hookBar off`, where the editor writes a section's off,
 * label=, show=), or a cell stepped by something (a section written out: its own line wins), at least one not declared
 * or bare and one something is stepped by. Each undeclared or bare name is a section, stepped as the table was (one step, a clock),
 * keeping its own line's attributes; the table loses its step= and is a table. A name not declared is an error
 * otherwise, and a bare line was a cell of no steps, so no piece that compiled before changes meaning. Each section, to
 * its table.
 */
function sectionTables(decls: Map<string, CellDecl>, error: Ctx['error']): Map<string, string> {
  const sections = new Map<string, string>();
  // (the names something is stepped by: a table of sections needs one of them, so a stepped braid of a mistyped name is
  // still "Unknown cell", as before)
  const clocks = new Set([...decls.values()].flatMap((d) => (d.step?.kind === 'driven' ? [d.step.driver.name] : [])));
  // (a line of attributes only: `&hookBar off`; a shift= turns its one step, which changes nothing, and the sheet's turn
  // writes one)
  const bare = (k: CellDecl | undefined) => !!k && !k.step && !k.over && !k.map && (k.braid.kind === 'blank' || (k.braid.kind === 'list' && !k.braid.tokens.length));
  for (const d of [...decls.values()]) {
    if (!d.step || d.over || d.map || d.braid.kind !== 'list' || !d.braid.tokens.length) continue;
    const names: string[] = [];
    for (const t of d.braid.tokens) {
      const a = t.atom;
      if (a.kind !== 'ref' || a.pick || a.shift || a.transpose || a.values || a.voicing || t.repeat !== 1 || t.subdivide !== 1 || t.elongate !== 1) break;
      const known = decls.get(a.name);
      if (known && !bare(known) && (!known.step || sections.has(a.name))) {
        // (a section given a line of steps or a table: the table would be a braid of unknown names — say which line,
        // and read it as the section it was meant to be, its steps and table left out, so that is the one error)
        const rest = d.braid.tokens.map((x) => (x.atom.kind === 'ref' ? x.atom.name : '')).filter((n) => n !== a.name);
        if (known.step || !rest.some((n) => n && !decls.has(n) && clocks.has(n))) break;
        error(
          `&${a.name} is a section of &${d.name}, so its line can carry attributes only (off, label=, tags=, show=, size=, shift=, restart=), not steps or a table of its own`,
          known.span,
        );
        decls.set(a.name, { ...known, over: null, map: null, braid: { kind: 'blank' } });
      }
      names.push(a.name);
    }
    // (a line stepped by the cell it plays, `&led step=&in lead &in`: a reader of a line not there yet, no table)
    if (d.step.kind === 'driven' && names.includes(d.step.driver.name)) continue;
    if (names.length !== d.braid.tokens.length || names.every((n) => decls.has(n) && !bare(decls.get(n))) || !names.some((n) => clocks.has(n))) continue;
    for (const [i, name] of names.entries()) {
      sections.set(name, d.name);
      const own = decls.get(name);
      if (own && !bare(own)) continue;
      const span = d.braid.tokens[i].span;
      const braid: CellDecl['braid'] = { kind: 'list', tokens: [{ atom: { kind: 'note', value: 0, alter: 0 }, repeat: 1, subdivide: 1, elongate: 1, span }] };
      decls.set(
        name,
        own
          ? { ...own, step: d.step, braid }
          : { name, span, over: null, shift: null, off: false, step: d.step, map: null, stride: null, bound: null, params: {}, paramSpans: {}, braid },
      );
    }
    decls.set(d.name, { ...d, step: null });
  }
  return sections;
}
