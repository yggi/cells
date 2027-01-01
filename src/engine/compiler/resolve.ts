/** Phase 2: the cells — each declaration resolved as a helix over its table, &refs followed (cycles caught). */
import { numberCellOf, valueSumOf } from '../valuesum';
import { isNote, type Atom, type CellDecl, type Expr, type Span, type Token } from '../ast';
import { footOf, innerSteps, leaves } from '../subseq';
import { DEFAULT_FREQ, MAX_SPLICE_DEPTH, ROOT, pickProblem, pickSteps, type ResolvedCell, type Unit } from '../program';
import { makesVoice } from '../attributes';
import { scan as scanOf } from '../../theory/modes';
import { beatCount, bentSteps, meterOfLevels, meterOfScan, noteValue, stepsPerPulse, withPulse, withSwing, bareSwingLevel, type Meter } from '../meter';
import { gridSteps, lengthOf as lengthIn, tableOf, unitsOf as unitsIn } from './tables';
import type { Cells, Ctx } from './context';
import type { Declared } from './declare';
import { notesCells, type Typed } from './sorts';
import type { Sort } from '../algebra';
import { styleRefs } from './bindings';
import { perSecond } from '../parser/units';

class Abort extends Error {}

/**
 * The Meter a braid is written as: meter(…) (a list of levels, with perBeat) or scan(…); none otherwise. swing= leans its
 * levels (#18), a bare one the level of its own steps.
 */
export function meterOf(d: Pick<CellDecl, 'braid' | 'params' | 'swing' | 'legato' | 'swingMoves'>): Meter | null {
  const { braid: b, params } = d;
  const { pulse } = params;
  const written =
    b.kind === 'scan'
      ? meterOfScan(b.steps)
      : b.kind === 'list' && b.perBeat !== undefined
        ? meterOfLevels(
            b.tokens.map((t) => (t.atom.kind === 'note' ? t.atom.value : 0)),
            b.signature,
          )
        : null;
  // (pulse= on a scan: the note value of its entries, decision 040)
  const whole = b.kind === 'scan' && typeof pulse === 'string' ? noteValue(pulse) : null;
  const m = written && whole ? withPulse(written, whole) : written;
  // (legato= by level, #94: its lines' default share)
  const felt = m && d.legato ? { ...m, legato: d.legato.flatMap((l) => (noteValue(l.level) === null ? [] : [{ ...l, whole: noteValue(l.level)! }])) } : m;
  if (!felt || typeof params.swing !== 'number') return felt;
  const levels = (d.swing ?? [{ level: bareSwingLevel(felt) ?? '', share: params.swing }]).flatMap((l) => {
    const whole = noteValue(l.level);
    return whole === null ? [] : [{ level: l.level, whole, share: l.share }];
  });
  // (a share moved by cells, decision 081, keeps its level even held straight: each bar's share is read into it)
  return d.swingMoves && levels.length ? { ...felt, swing: levels } : withSwing(felt, levels);
}

/**
 * A meter bent (decision 080): its steps' starts over the bars its table spans. The level's nodes (`bend=4n:`, its beats in
 * 4/4) take the table's lengths in turn, each node's steps even within it; a table of as many entries as the bar has nodes
 * bends each bar alike, a longer one spans bars (a tempo map), cycled at the least number of whole bars that holds it.
 */
function bentOf(d: CellDecl, warn: Ctx['warn'], declOf: (name: string) => CellDecl | undefined): Partial<{ bend: NonNullable<ResolvedCell['bend']> }> {
  const m = meterOf(d);
  const bend = d.bend!;
  const span = d.paramSpans.bend ?? d.span;
  if (!m) return (warn(`bend= is on a meter: &${d.name} is none`, span), {});
  const whole = noteValue(bend.level);
  const steps = m.levels.length;
  const per = whole === null ? NaN : (steps * whole * m.unit) / m.pulses;
  if (!(per >= 1) || !Number.isInteger(per) || steps % per !== 0)
    return (warn(`bend=${bend.level}: the bar of &${d.name} has no whole number of ${bend.level} nodes to bend`, span), {});
  const t = declOf(bend.table.name);
  const table =
    t?.braid.kind === 'list'
      ? t.braid.tokens.flatMap((tok) => (tok.atom.kind === 'note' ? Array.from({ length: Math.max(1, tok.repeat) }, () => (tok.atom as { value: number }).value) : [NaN]))
      : [];
  if (!table.length || table.some((x) => !(x > 0))) return (warn(`bend=${bend.level}:&${bend.table.name}: a table of lengths, each above 0`, span), {});
  const nodes = steps / per;
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  const bars = table.length / gcd(nodes, table.length);
  // (at its depth, decision 081: as written where none is given; a depth moved by cells held at its first end, or 1)
  const { positions, lap } = bentSteps(table, per, nodes, bars, bend.depth ?? 1);
  const moves = bend.depthMoves;
  return {
    bend: {
      positions,
      lap,
      bars,
      tableCell: bend.table.name,
      ...(moves ? { depth: { range: moves.range, factors: moves.factors.map((f) => f.name), table, per, nodes } } : {}),
    },
  };
}

/** A meter's steps a beat: what its bpm is read through (1 when it has no meter). */
export const stepsPerBeat = (m: Meter | null): number => (m ? (stepsPerPulse(m) * m.pulses) / beatCount(m) : 1);

/**
 * The cells a mix reads by value (decisions 087, 088): compile writes a cell that is one number as its number, and notes
 * with their levels as their product, before a mix is typed, so no reference is left for the graph. They are named here, so
 * each is a wire: the number cells and the notes with their levels a mix names whole, and, for a cell that is itself notes
 * with their levels (`&bassLine [&roots * .5]`), the cells its product names.
 */
function namedByValue(d: CellDecl, decls: ReadonlyMap<string, CellDecl>, isNotes: (name: string) => boolean): string[] {
  // (a sum of values draws each cell it names already, a repeat counted: decision 079)
  if (valueSumOf(d.name, decls) !== null) return [];
  const exprs = d.braid.kind === 'list' ? d.braid.tokens.flatMap((t) => (t.atom.kind === 'mix' ? t.atom.exprs : [])) : [];
  const names: string[] = [];
  const walk = (e: Expr, own: boolean): void => {
    if (e.k === 'ref') {
      const n = e.ref.name;
      if (!decls.has(n) || valueSumOf(n, decls) !== null) return;
      if (own || numberCellOf(decls.get(n)) !== null || isNotes(n) || decls.get(n)!.plus) names.push(n);
    } else if (e.k === 'sum') for (const it of e.items) walk(it.e, own);
    else if (e.k === 'prod') for (const f of e.factors) walk(f, own);
    else if (e.k === 'cmp') for (const x of [e.a, e.b]) walk(x, own);
  };
  // (a cell that is notes with their levels names the cells of its own product; a mix, the ones it reads whole)
  const own = isNotes(d.name);
  for (const e of exprs) walk(e, own);
  return names;
}

export function resolveCells(ctx: Ctx, { decls, implicit, implicitRoot, overOk, stacks }: Declared, typed: Typed, sortOf: (name: string) => Sort): Cells {
  const isNotes = notesCells(ctx, decls);
  const { rateOf, error, warn, broken, unknownCell } = ctx;

  const cells = new Map<string, ResolvedCell>();
  const lengthOf = (name: string) => lengthIn(decls, name);
  const unitsOf = (d: Parameters<typeof unitsIn>[1]) => unitsIn(decls, d);
  // ---- &refs (time structure), with cycle detection
  const visiting: string[] = [];
  // (cells on a chain spliced too deep: said once, at the link that goes over, and not walked again from each link)
  const tooDeep = new Set<string>();
  const resolve = (name: string, at: Span): ResolvedCell => {
    const done = cells.get(name);
    if (done) return done;
    if (tooDeep.has(name)) {
      for (const v of visiting) (tooDeep.add(v), broken.add(v));
      throw new Abort();
    }
    const d = decls.get(name)!;
    // (a mix of cells with no voice: the sum of their values, decision 079; no sound, so no mix)
    const sum = stacks.has(name) ? null : valueSumOf(name, decls);
    if (visiting.length >= MAX_SPLICE_DEPTH) {
      // (once: a chain of thousands would otherwise be reported once per 256 of its links)
      if (!tooDeep.size)
        error(
          `&${visiting[0]} splices cells into each other more than ${MAX_SPLICE_DEPTH} deep (&${visiting[0]} → &${visiting[1]} → … → &${name}): write a long chain as one braid`,
          at,
        );
      for (const v of [...visiting, name]) (tooDeep.add(v), broken.add(v));
      throw new Abort();
    }
    if (visiting.includes(name)) {
      error(`Circular reference: ${[...visiting.slice(visiting.indexOf(name)), name].map((n) => '&' + n).join(' → ')}`, at);
      throw new Abort();
    }
    visiting.push(name);
    const units = unitsOf(d);
    const children = new Map<string, number>();
    const unitSteps: number[] = [];
    const toks = d.braid.kind === 'list' ? d.braid.tokens : [];
    // a splice: its cell resolved (a loop or an unknown name is an error), what it takes of it checked
    const splice = (a: Extract<Unit['atom'], { kind: 'ref' }>, span: Span, times: number): number => {
      const ref = a.name;
      if (!decls.has(ref)) {
        // (a cell whose line failed: what uses it can't resolve either, and says nothing more)
        if (broken.has(ref)) for (const v of visiting) broken.add(v);
        unknownCell(ref, span);
        throw new Abort();
      }
      const child = resolve(ref, span);
      const picked = pickSteps(child, a.pick);
      if (picked === null) {
        error(pickProblem(child, a.pick), span);
        throw new Abort();
      }
      children.set(ref, (children.get(ref) ?? 0) + times);
      return picked;
    };
    units.forEach((u, i) => {
      let unit = 1;
      const span = toks[i]?.span ?? d.span;
      if (u.atom.kind === 'ref') unit = splice(u.atom, span, u.repeat * u.subdivide);
      // (a splice inside a subsequence takes its slot, whatever its length: the step stays one; written bare, &x/2, its own steps)
      const inner = new Map<Atom, number>();
      for (const t of innerSteps<Token>(u.atom)) if (t.atom.kind === 'ref') inner.set(t.atom, splice(t.atom, t.span ?? span, t.repeat * t.subdivide));
      if (u.atom.kind === 'seq') unit = footOf(u.atom, (x) => inner.get(x) || 1);
      unitSteps.push(unit * u.elongate * u.repeat);
    });
    const steps = unitSteps.reduce((a, b) => a + b, 0);
    visiting.pop();
    const o = tableOf(d);
    const b = d.braid;
    // loop= is a rate (#1027's (a)): a line of steps written with it starts notes, as step= does, unless it says hold (or
    // ramp); a voice's, a meter's, a mix's or the sound card's loop= reads no steps of its own, so it is a rate alone, and a
    // wave (a braid at an audio rate) starts none whichever way its rate is written: it is a waveform, or FM in a pitch sum (#1044)
    const voice = makesVoice(d);
    const stepped = (b.kind === 'list' && !units.every((u) => u.atom.kind === 'mix')) || b.kind === 'wave' || b.kind === 'noise';
    const events = !!d.step?.whole && !d.hold && d.map?.kind !== 'lin' && d.map?.kind !== 'sample' && !voice && stepped;
    const cell: ResolvedCell = {
      name,
      span: d.span,
      root: o === null,
      implicit: (name === ROOT && implicitRoot) || implicit.has(name),
      over: o === null ? null : (d.over?.name ?? null),
      overShift: d.over?.shift ?? 0,
      context: o ?? name,
      cycle: o === null ? gridSteps(d) : lengthOf(name),
      bound: d.bound,
      restart: d.step?.restart?.on ? null : (d.step?.restart?.n ?? null),
      ...(d.step?.restart?.on ? { restartOn: d.step.restart.on.name } : {}),
      lambda: d.lambda ?? null,
      frees: d.frees ?? [],
      show: d.show ?? null,
      ...(d.paramSpans?.show ? { showSpan: d.paramSpans.show } : {}),
      laps: d.laps ?? null,
      loops: (!!d.step?.whole && !events) || !!d.hold || sortOf(name) === 'wave',
      ...(d.hold && !voice && sortOf(name) !== 'wave' ? { held: true } : {}),
      chance: d.chance ?? 0.5,
      ...(d.chanceFrom ? { chanceFrom: d.chanceFrom } : {}),
      seed: d.seed ?? 0,
      seeded: d.seed !== null && d.seed !== undefined,
      size: d.size ?? 1,
      tags: (d.tags ?? '')
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      about: (d.about ?? []).map((r) => r.name),
      ...(d.base ? { base: { name: d.base.name, ...(d.base.transpose ? { transpose: d.base.transpose } : {}), ...(d.base.degree ? { degree: d.base.degree } : {}) } } : {}),
      beat: stepsPerBeat(meterOf(d)),
      meter: meterOf(d),
      ...(d.swingMoves ? { swingMoves: { level: d.swingMoves.level, range: d.swingMoves.range, factors: d.swingMoves.factors.map((f) => f.name) } } : {}),
      ...tempoMovesOf(d, steps, stepsPerBeat(meterOf(d))),
      label: d.label ?? null,
      note: isNote(d),
      env: d.env?.name ?? null,
      pitch: d.pitch?.name ?? null,
      braid: o === null ? 'blank' : b.kind,
      units,
      scan: b.kind === 'scan' ? { lap: scanOf(b.steps).lap, steps: b.steps } : null,
      ...(d.bend ? bentOf(d, warn, (n) => decls.get(n)) : {}),
      ...(d.readsSlot ? { readsSlot: d.readsSlot } : {}),
      ...(d.swingFrom ? { swingFrom: d.swingFrom.name } : {}),
      ...(() => {
        const reads = [...new Set([...(d.valueReads ?? []), ...namedByValue(d, decls, isNotes), ...(d.plus?.names ?? [])])];
        return reads.length ? { valueReads: reads } : {};
      })(),
      ...(d.style ? { styleReads: [...new Set(styleRefs(d.style).map((r) => r.name))] } : {}),
      shift: d.shift ?? 0,
      ...(d.tonic ? { tonic: d.tonic.name } : {}),
      ...(b.kind === 'scan' && b.phaseCell && d.over ? { phase: { cell: b.phaseCell.name, k: b.phaseCell.k, n: b.phaseCell.n, key: d.over.name } } : {}),
      off: d.off,
      ...(d.edge ? { rampEdge: true } : {}),
      ...(d.gaps ? { gaps: true } : {}),
      ...(d.plus ? { plus: { terms: d.plus.terms, constant: d.plus.constant }, ...(d.plus.lineOf ? { lineOf: d.plus.lineOf } : {}) } : {}),
      ...(d.on ? { on: d.on.name } : {}),
      ...(d.snap !== undefined ? { snap: d.snap } : {}),
      ...(d.snapFrom ? { snapFrom: d.snapFrom } : {}),
      ...(d.tie !== undefined ? { tie: d.tie } : {}),
      ...(d.lead ? { lead: d.lead } : {}),
      ...(d.each ? { each: true } : {}),
      ...(b.kind === 'list' && b.figure ? { figure: b.figure } : {}),
      ...(d.helix ? { helix: d.helix } : {}),
      oneshot: !!d.oneshot,
      ...(d.drumNote !== undefined ? { drumNote: d.drumNote } : {}),
      glide: typeof d.params.glide === 'number' && d.params.glide > 0 ? d.params.glide : 0,
      children,
      steps,
      unitSteps,
      hasValues: units.some((u) => leaves(u.atom).some((a) => a.kind === 'note' || a.kind === 'chord')),
      step:
        d.step?.kind === 'driven'
          ? {
              driver: d.step.driver.name,
              cycle: d.step.cycle,
              whole: d.step.whole,
              chain: d.step.chain,
            }
          : null,
      paramClocks: Object.fromEntries(
        Object.entries(d.paramClocks ?? {}).flatMap(([k, st]) =>
          st.kind === 'driven' ? [[k, { driver: st.driver.name, cycle: st.cycle, whole: st.whole, chain: st.chain }]] : [],
        ),
      ),
      map: d.map
        ? d.map.kind === 'table'
          ? { kind: 'table', table: d.map.table.name }
          : d.map.kind === 'edo'
            ? { kind: 'edo', period: d.map.period }
            : d.map.kind === 'ratios'
              ? { kind: 'ratios', ratios: d.braid.kind === 'list' ? d.braid.tokens.map((t) => (t.atom.kind === 'note' ? t.atom.value : NaN)) : [] }
              : d.map.kind === 'midi'
                ? { kind: 'midi', channel: d.map.channel, port: d.map.port }
                : { kind: d.map.kind }
        : null,
      // a mix: one chord of sounds — or, on a sound card, its channels written in place (all their voices); a MIDI
      // card's entries are channels of notes, not a mix (bindings.ts reads them)
      // (a stack a gate plays is its part, each line played by the gate: no sound of its own, so it mixes nothing)
      // (notes with their levels, decision 087: no sound of its own either; a mix that names it reads its product)
      mix:
        stacks.has(name) || isNotes(name)
          ? []
          : sum
            ? null
            : units.length > 0 && units.every((u) => u.atom.kind === 'mix') && (units.length === 1 || d.map?.kind === 'sample') && d.map?.kind !== 'midi'
              ? units.flatMap((u) => (u.atom.kind === 'mix' ? typed(u.atom) : []))
              : null,
      ...(sum ? { sum } : {}),
      sink: d.map?.kind === 'sample',
      sort: sortOf(name),
      ...(d.fill ? { fill: d.fill } : {}),
      ...(d.text !== undefined ? { text: d.text } : {}),
      ...(d.strip ? { strip: d.strip } : {}),
      ...(d.map?.kind === 'midi' ? { chords: units.map((u) => (u.atom.kind === 'mix' ? typed(u.atom) : null)) } : {}),
      clock: null,
      rate: 0,
      stride: d.stride ?? 1,
      params: d.params,
      paramCells: Object.fromEntries(
        Object.entries(d.paramCells ?? {}).map(([k, v]) => [k, { range: v.range, factors: v.factors.map((f) => f.name), ...(v.to !== undefined ? { to: v.to } : {}) }]),
      ),
      // a sound parameter makes a voice; a physical cell's (motor=, write=, postgain= on the sound card …) doesn't
      voice,
      freq:
        d.step?.kind === 'rate' || d.step?.kind === 'env'
          ? d.step.whole
            ? (rateOf(d.step) ?? DEFAULT_FREQ)
            : (rateOf(d.step) ?? DEFAULT_FREQ) / Math.max(1, steps)
          : DEFAULT_FREQ,
      kit: false,
      ...(d.gate ? { gate: d.gate } : {}),
    };
    cells.set(name, cell);
    return cell;
  };
  for (const [name, d] of decls) {
    if (!overOk.get(name)) continue;
    try {
      resolve(name, d.span);
    } catch (e) {
      if (!(e instanceof Abort)) throw e;
      visiting.length = 0;
    }
  }

  for (const [name, d] of decls) {
    const cell = cells.get(name);
    if (!cell || cell.root) continue;
    const o = cell.over ?? ROOT;
    if (!cells.get(o)?.root && d.braid.kind === 'list' && d.braid.tokens.some((t) => t.atom.kind === 'note' && !Number.isInteger(t.atom.value)))
      warn(`&${o} is a table, so decimal indexes are rounded down`, d.span);
  }
  return cells;
}

/** A meter's rate moved by cells (#1102), or a line's own (#1145): its range in beats a second, and its cells; a body's tuning, in hertz. */
function tempoMovesOf(
  d: CellDecl,
  steps: number,
  beat: number,
): { tempoMoves?: { range: [number, number]; factors: string[] }; tuneMoves?: { range: [number, number]; factors: string[] } } {
  const mv = d.step?.kind === 'rate' ? d.step.moves : undefined;
  if (!mv?.range) return {};
  // (a body's tuning moved by cells, `loop=434..446hz * &k` (#1145): its range in hertz, for the host that rings it)
  if (d.step!.whole && typeof d.params.body === 'string')
    return { tuneMoves: { range: [perSecond(mv.range[0], mv.unit), perSecond(mv.range[1], mv.unit)], factors: mv.factors.map((f) => f.name) } };
  // (a lap's rate is its steps' by how many it has, `loop=1..2 * &k`: decision 154)
  const by = d.step!.whole ? Math.max(1, steps) / beat : 1;
  return { tempoMoves: { range: [perSecond(mv.range[0], mv.unit) * by, perSecond(mv.range[1], mv.unit) * by], factors: mv.factors.map((f) => f.name) } };
}
