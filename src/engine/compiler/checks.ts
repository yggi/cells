/** Phase 5: what the physical and sounding cells refer to, and what their values say — resonators, tapes, FM, moving parameters, envelopes, grids. */
import { AXES, SLOTS } from '../style';
import { BODIES, CV_LAPS, isMidiCard, ROOT } from '../program';
import { notesCells, sortOfCells } from './sorts';
import { FILTER_MODELS, filterModel, MOVING_PARAMS } from '../attributes';
import { DOUGH_SOURCES } from '../dough-params';
import { ownRate, refsOf } from '../readers';
import type { Clock, ResolvedCell } from '../program';
import { leaves } from '../subseq';
import type { CellDecl, StepSpec } from '../ast';
import type { Cells, Ctx } from './context';

/**
 * A spliced cell that steps otherwise than the line that splices it (#973, the owner 2026-12-02): it would play at the
 * line's step, its own step= unread, so it is an error, which keeps honouring its own step open as an additive change.
 * Steps are compared by what they are, steps a second through their clocks, so `beat/2` in 4/4 and `8n` are one step;
 * a cell with no step= of its own splices anywhere.
 */
export function checkSplices(ctx: Ctx, decls: ReadonlyMap<string, CellDecl>, cells: Cells, clocks: ReadonlyMap<string, Clock>): void {
  const perSecond = (c: ResolvedCell) => (c.clock ? (clocks.get(c.clock)?.perSecond ?? null) : null);
  const rate = (c: ResolvedCell) => {
    const p = perSecond(c);
    return p === null ? null : p * ownRate(c);
  };
  for (const d of decls.values()) {
    const host = cells.get(d.name);
    if (!d.step || d.step.whole || !host?.clock || host.loops || d.braid.kind !== 'list') continue;
    const at = rate(host);
    if (at === null) continue;
    const seen = new Set<string>();
    for (const t of d.braid.tokens)
      for (const a of leaves(t.atom)) {
        if (a.kind !== 'ref' || seen.has(a.name)) continue;
        seen.add(a.name);
        const s = decls.get(a.name);
        const c = cells.get(a.name);
        if (!s?.step || s.step.whole || !c?.clock || c.loops) continue;
        const own = rate(c);
        if (own === null || Math.abs(own - at) <= 1e-9 * Math.max(own, at)) continue;
        ctx.error(
          `&${a.name} step=${stepWritten(s.step)}: spliced into &${d.name}, which steps at ${stepWritten(d.step)}, it would play at that step: write step=${stepWritten(d.step)} on &${a.name}, or no step= (#973)`,
          s.step.span,
        );
      }
  }
}

export function checkCells(
  ctx: Ctx,
  decls: ReadonlyMap<string, CellDecl>,
  cells: Cells,
  sections: ReadonlyMap<string, string> = new Map(),
  bands: ReadonlyMap<string, readonly string[]> = new Map(),
): void {
  const { error, warn, unknownCell } = ctx;
  // a key's tonic read from a meter (#613): its first level read as a pitch class, C; said, and played as it was
  for (const d of decls.values()) {
    const t = d.tonic ? cells.get(d.tonic.name) : undefined;
    if (t?.meter) warn(`&${t.name} is a meter: a key's tonic is a note (&tonic D); a meter's first level is read as its pitch class`, d.tonic!.span);
  }
  // resonators: body= one of the known bodies; couple= another resonator; excite= a mix
  for (const c of cells.values()) {
    const span = (k: string) => decls.get(c.name)?.paramSpans?.[k] ?? decls.get(c.name)!.span;
    if (typeof c.params.body === 'string' && !(c.params.body in BODIES)) error(`body=${c.params.body}: one of ${Object.keys(BODIES).join(', ')}`, span('body'));
    if (typeof c.params.board === 'string' && c.params.board !== 'none' && !(c.params.board in BODIES))
      error(`board=${c.params.board}: none, or one of ${Object.keys(BODIES).join(', ')}`, span('board'));
    // (its filters' model, decision 074: a word, or superdough's number for one)
    if (c.params.ftype !== undefined && filterModel(c.params.ftype) === null)
      error(`ftype=${c.params.ftype}: its filters' model is one of ${FILTER_MODELS.join(', ')} (or superdough's 0, 1, 2)`, span('ftype'));
    if (typeof c.params.couple === 'string') {
      const o = cells.get(c.params.couple);
      if (!o) unknownCell(c.params.couple, span('couple'));
      else if (typeof o.params.body !== 'string') error(`couple=&${o.name}: it couples to another resonator (a cell with body=)`, span('couple'));
    }
    if (typeof c.params.excite === 'string' && !cells.get(c.params.excite)?.mix) error(`excite=&${c.params.excite}: a resonator is driven by sound — a mix`, span('excite'));
  }
  // show=mix:&grid names the grid a mix's colours follow (layout/show.ts heardGrid)
  for (const c of cells.values()) {
    const named = c.show?.startsWith('mix:&') ? c.show.slice('mix:&'.length) : null;
    if (named === null) continue;
    const span = decls.get(c.name)?.paramSpans?.show ?? decls.get(c.name)!.span;
    const g = cells.get(named);
    if (!c.mix) warn(`show=mix:&${named} does nothing on &${c.name}: it names the grid a mix's colours follow, and &${c.name} isn't a mix`, span);
    else if (!g) unknownCell(named, span);
    else if (!g.root) warn(`show=mix:&${named}: a mix's colours follow a grid (a cell with map=edo), not &${named}`, span);
  }
  // tapes: write= names what it records (not a voice); play= names a tape (a cell with write=)
  for (const c of cells.values()) {
    const span = (k: string) => decls.get(c.name)?.paramSpans?.[k] ?? decls.get(c.name)!.span;
    if (typeof c.params.write === 'string') {
      const w = cells.get(c.params.write);
      if (!w) unknownCell(c.params.write, span('write'));
      else if (w.voice) error(`write=&${w.name}: a tape records what plays — a melody, not a voice`, span('write'));
    }
    if (typeof c.params.play === 'string') {
      const t = cells.get(c.params.play);
      if (!t) unknownCell(c.params.play, span('play'));
      else if (typeof t.params.write !== 'string') error(`play=&${t.name}: a read head plays a tape — a cell with write= (what it records)`, span('play'));
    }
  }
  // FM: fm= names a voice; a chain of modulators may not come back round to where it began
  for (const c of cells.values()) {
    const first = c.params.fm;
    if (typeof first !== 'string') continue;
    const span = decls.get(c.name)?.paramSpans?.fm ?? decls.get(c.name)!.span;
    const m = cells.get(first);
    if (!m) unknownCell(first, span);
    else if (!m.voice) error(`fm=&${first}: a modulator is a voice (s=sine ratio=…)`, span);
    else {
      const seen = new Set([c.name]);
      for (let at: string | undefined = first; at; at = typeof cells.get(at)?.params.fm === 'string' ? (cells.get(at)!.params.fm as string) : undefined) {
        if (seen.has(at)) {
          error(`fm=&${first}: the modulators come back round to &${at} — FM chains can't loop`, span);
          break;
        }
        seen.add(at);
      }
    }
  }
  // parameters that move: only those that can, through cells that exist; one envelope at most
  const sortOf = sortOfCells(ctx, decls);
  const isNotes = notesCells(ctx, decls);
  for (const d of decls.values())
    for (const [key, pc] of Object.entries(d.paramCells ?? {})) {
      // (an envelope's slots move on a map=adsr cell, and s= as a blend of two waves: #411)
      const slot = (d.map?.kind === 'adsr' && SLOTS.adsr!.includes(key)) || (d.map?.kind === 'style' && SLOTS.style!.includes(key));
      const blend = key === 's' && pc.to !== undefined;
      if (blend) {
        const waves = [d.params.s, pc.to].map((w) => (typeof w === 'string' ? DOUGH_SOURCES[w] : undefined));
        if (waves.some((w) => w === undefined || w === 'white' || w === 'pink' || w === 'brown'))
          error(`s=${d.params.s}..${pc.to}: a blend is of two of the waves, sine tri saw square (or their other names)`, pc.span);
      } else if (!MOVING_PARAMS.has(key) && !slot)
        error(
          `${key}= can't move: it takes a number (these can: ${[...MOVING_PARAMS].join(' ')}; on a map=adsr cell, its slots; on a map=style cell, its axes; s= as a blend of two waves, s=tri..square * &x)`,
          pc.span,
        );
      if (pc.range && !(pc.range[0] >= 0 && pc.range[1] >= 0)) error(`${key}=: a range of positive values, low..high`, pc.span);
      let envs = 0;
      for (const f of pc.factors) {
        const fc = cells.get(f.name);
        if (!fc) unknownCell(f.name, f.span);
        else if (fc.map?.kind === 'adsr') envs++;
        // (notes with their levels are what a voice plays, not a value: decision 087)
        else if (isNotes(f.name))
          error(
            `${key}= * &${f.name}: &${f.name} is notes with their levels (a product with no voice), what a voice plays, not a value that moves: multiply it by a voice in a mix`,
            f.span,
          );
        // (a factor is a CV: a voice isn't one, #426, and one turning at an audio rate is read at CV_LAPS, #427)
        else if (sortOf(f.name) === 'signal')
          warn(`${key}= * &${f.name}: &${f.name} is a sound, not a value that moves, and moves nothing here. A CV is a braid: &${f.name} loop=.5 sin(12)`, f.span);
        else if (sortOf(f.name) === 'wave')
          warn(
            `${key}= * &${f.name}: &${f.name} turns at an audio rate, and ${key}= follows a cell turning at most ${CV_LAPS} times a second: it is read turning at that. A sound moved at an audio rate is FM's: fm= a voice`,
            f.span,
          );
      }
      if (envs > 1) error(`${key}=: one envelope (map=adsr) at most — the other factors scale it`, pc.span);
      if (envs && !pc.range) error(`${key}=&env: an envelope runs 0 to 1 — give it a range: ${key}=200..3000 * &env`, pc.span);
    }
  // legato= (#94): a share of each note's held length, above 0 — as written, left free, or each number of the cell it reads
  for (const d of decls.values()) {
    const share = d.params.legato;
    const span = d.paramSpans.legato ?? d.span;
    const free = d.frees?.find((f) => f.key === 'param' && f.param === 'legato');
    const bad = (what: string) => error(`legato=${what}: a share of each note's held length is above 0 (.5 staccato, 1 as written, 1.5 into the next)`, span);
    if (typeof share === 'string') error(`legato=${share}: a share (.5), free(.5, .25..2.5) or a cell of shares (&artic)`, span);
    else if (typeof share === 'number' && !(share > 0)) bad(String(share));
    else if (free && !(free.lo > 0)) bad(`free(${free.value}, ${free.lo}..${free.hi})`);
    // (by level, on a meter: its lines' default)
    const low = d.legato?.find((l) => !(l.share > 0));
    if (low) bad(`${low.level}:${low.share}`);
    if (d.legato && !cells.get(d.name)?.meter)
      warn(`legato=${d.legato.map((l) => `${l.level}:${l.share}`).join(',')} gives the lines tapping a meter their share: &${d.name} is not a meter, so it does nothing`, span);
    const pc = d.paramCells?.legato;
    if (pc?.range && !(pc.range[0] > 0)) bad(`${pc.range[0]}..${pc.range[1]}`);
    for (const f of pc && !pc.range ? pc.factors : []) {
      const fd = decls.get(f.name);
      const shares =
        fd?.braid.kind === 'list'
          ? fd.braid.tokens.flatMap((t) => leaves(t.atom)).flatMap((a) => (a.kind === 'note' ? [a.value + a.alter] : a.kind === 'chord' ? a.notes : []))
          : [];
      const low = shares.find((v) => !(v > 0));
      if (low !== undefined) bad(`&${f.name}: its ${low}`);
    }
  }
  // an envelope's slot moved by a cell alone (attack=&k, #597): its values the slot's, seconds above 0, a sustain 0 to 1
  for (const d of decls.values()) {
    if (d.map?.kind !== 'adsr') continue;
    for (const [slot, pc] of Object.entries(d.paramCells ?? {})) {
      if (pc.range || !SLOTS.adsr!.includes(slot)) continue;
      for (const f of pc.factors) {
        const fd = decls.get(f.name);
        const values =
          fd && fd.map?.kind !== 'adsr' && fd.braid.kind === 'list'
            ? fd.braid.tokens.flatMap((t) => leaves(t.atom)).flatMap((a) => (a.kind === 'note' ? [a.value + a.alter] : a.kind === 'chord' ? a.notes : []))
            : [];
        const bad = values.find((v) => (slot === 'sustain' ? !(v >= 0 && v <= 1) : !(v >= 0)));
        if (bad !== undefined)
          error(
            slot === 'sustain'
              ? `sustain=&${f.name}: a sustain is a level, 0 to 1, and &${f.name} holds ${bad}`
              : `${slot}=&${f.name}: ${slot === 'attack' ? 'an' : 'a'} ${slot} is seconds, 0 or more, and &${f.name} holds ${bad}`,
            pc.span,
          );
      }
    }
  }
  for (const d of decls.values())
    if (d.stride !== null && d.step?.kind !== 'driven' && d.step?.kind !== 'tap') warn(`stride= only matters with step=&cell or a tap (step=1m)`, d.paramSpans?.stride ?? d.span);
  // (playing each note through is a voice's, #440: on any other cell it does nothing)
  for (const d of decls.values())
    if (d.oneshot && cells.get(d.name) && !cells.get(d.name)!.voice)
      warn(`oneshot=1 is a voice's: &${d.name} is no voice, so it does nothing (put it on the voice that plays its notes)`, d.span);
  // (wrap is a ramp's, #931: on a line that doesn't ramp it does nothing)
  for (const d of decls.values()) if (d.wrap && d.map?.kind !== 'lin') warn(`wrap is a ramp's: &${d.name} has no ramp, so it does nothing (write ramp wrap)`, d.span);
  for (const d of decls.values())
    if (d.edge && d.map?.kind !== 'lin' && /^\w+$/.test(d.name)) warn(`edge is a ramp's: &${d.name} has no ramp, so it does nothing (write ramp edge)`, d.span);
  // (a ramp's ends, #1030: one whose last value isn't its first says whether it comes round (wrap) or holds (edge); written
  // with neither it holds, as edge does, and warns, so the default can turn to coming round without a piece changing. A
  // wave turning at an audio rate comes round already, wave.ts)
  for (const d of decls.values())
    if (d.map?.kind === 'lin' && !d.wrap && !d.edge && /^\w+$/.test(d.name) && d.step && sortOf(d.name) !== 'wave' && !closes(d))
      warn(
        `${OPEN_RAMP}: &${d.name} ends where it doesn't start, and holds its last value until its lap starts again; write edge to say so, or wrap to ramp round to its first (#1030)`,
        d.span,
      );
  for (const d of decls.values()) {
    for (const [key, r] of [
      ['env', d.env],
      ['pitch', d.pitch],
    ] as const) {
      if (!r) continue;
      const t = cells.get(r.name);
      if (!t) unknownCell(r.name, r.span);
      else if (key === 'env' && t.map?.kind !== 'adsr' && t.map?.kind !== 'amp' && t.map?.kind !== 'lin' && t.map?.kind !== 'db')
        error(`env= takes a volume: a cell with map=adsr (an envelope), map=amp, map=db or ramp`, r.span);
      else if (key === 'pitch' && (t.map?.kind === 'adsr' || t.map?.kind === 'amp' || t.map?.kind === 'db'))
        error(`pitch= takes a pitch (a vibrato, ramp to glide), not a volume`, r.span);
    }
  }
  for (const d of decls.values()) {
    if (d.map?.kind !== 'adsr') continue;
    const vals = d.braid.kind === 'list' ? d.braid.tokens.map((t) => (t.atom.kind === 'note' ? t.atom.value : NaN)) : [];
    if (vals.length !== 4 || vals.some((v) => !(v >= 0)) || vals[2] > 1)
      error(`map=adsr takes four numbers: attack decay sustain release — seconds, and sustain a level 0…1 (map=adsr .01 .3 .5 .4)`, d.map.span);
  }
  // a style (decision 063): a value for each axis, in the table's order, each within its range
  for (const d of decls.values()) {
    if (d.map?.kind !== 'style') continue;
    const vals = d.braid.kind === 'list' ? d.braid.tokens.map((t) => (t.atom.kind === 'note' ? t.atom.value : NaN)) : [];
    if (vals.length !== AXES.length || vals.some((v, i) => !(v >= AXES[i]!.range[0] && v <= AXES[i]!.range[1])))
      error(
        `map=style takes a value for each axis, in order: ${AXES.map((a) => `${a.name} (${a.range[0]} to ${a.range[1]})`).join(', ')} (map=style .3 .45 .55 .5, or sync=.3 harm=.45 bite=.55 mood=.5)`,
        d.map.span,
      );
  }
  for (const d of decls.values()) {
    if (d.map?.kind !== 'ratios') continue;
    const vals = d.braid.kind === 'list' ? d.braid.tokens.map((t) => (t.atom.kind === 'note' ? t.atom.value : NaN)) : [];
    if (d.over !== null) error(`A grid (map=ratios) reads nothing: its braid is its tones`, d.map.span);
    else if (vals.length < 2 || vals.some((v, i) => !(v > 0) || (i > 0 && !(v > vals[i - 1]))))
      error(`map=ratios lists one period's tones as rising ratios, the last the period: map=ratios 1 9/8 5/4 4/3 3/2 5/3 15/8 2`, d.map.span);
  }
  for (const d of decls.values()) {
    if (d.map?.kind !== 'edo') continue;
    if (d.over !== null || d.braid.kind !== 'blank') error(`A grid (map=edo, map=ed(r)) reads nothing and has no braid: &${d.name} map=edo(19)`, d.map.span);
    // (a grid's size is its map's, decision 040, #75)
    else if (d.cycle !== null && d.name !== ROOT) {
      const map = d.map.period === 2 ? `edo(${d.cycle})` : `ed(${d.cycle}, ${ratioText(d.map.period)})`;
      const span = d.paramSpans.cycle ?? d.span;
      if (d.cycle === 0) error(`A grid has at least one step: its size is its map's, map=edo(19)`, span);
      else if (d.map.steps !== null)
        warn(`cycle=${d.cycle} does nothing on a grid whose map says its size (map=${d.map.period === 2 ? 'edo' : 'ed'}(${d.map.steps}…)): leave it out`, span);
      else error(`a grid's size is its map's, map=${map}: cycle= does not say it`, span);
    }
  }
  // a table is its numbers: cells spliced into one are skipped when it is read (over=), unless it is a
  // kit (a table of voices), a table of sections (its entries are clocks, a selector switches them: decision 016) or a
  // band (its entries performers, a selector switches their sound: decision 061)
  for (const d of decls.values()) {
    const t = d.over ? cells.get(d.over.name) : undefined;
    if (!t || t.kit || bands.has(t.name)) continue;
    const refs = refsOf(t);
    // (a selector of mixes, the form before decision 016, has said so already: declare.ts)
    if (!refs.length || refs.every((r) => sections.get(r) === t.name) || ctx.broken.has(d.name)) continue;
    const listed = [...new Set(refs)].map((r) => '&' + r).join(' ');
    warn(
      `&${t.name} is read as a table, but its cells (${listed}) aren't entries: a table is its numbers. To play cells one after another, splice them into a braid (&${d.name} ${listed}); choosing a melody per step isn't built yet (#29)`,
      d.over!.span,
    );
  }
  // a section nothing is stepped or looped by: a section with nothing in it (or a name mistyped where it is used)
  for (const [section, table] of sections)
    if (![...cells.values()].some((c) => c.step?.driver === section || Object.values(c.paramClocks).some((p) => p.driver === section)))
      warn(`&${section} is a section of &${table}, but nothing is stepped by it: step=&${section} on what it should play (or a name mistyped)`, decls.get(section)!.span);
  // map=&table reads a table's numbers: a mix or a card has none
  for (const d of decls.values()) {
    const t = d.map?.kind === 'table' ? cells.get(d.map.table.name) : undefined;
    if (t && (t.mix || t.sink || isMidiCard(t)))
      warn(
        `map=&${t.name}: a map reads a table's numbers, and &${t.name} is ${isMidiCard(t) ? 'a MIDI card' : t.sink ? 'the sound card' : 'a mix'}, which has none: nothing is mapped`,
        d.map!.span,
      );
  }
  // a MIDI card on one channel (map=midi(3)): a repeated entry sends each of its notes again on that channel
  for (const c of cells.values()) {
    const channel = c.map?.kind === 'midi' ? c.map.channel : null;
    if (channel === null) continue;
    const d = decls.get(c.name);
    const toks = d?.braid.kind === 'list' ? d.braid.tokens : [];
    toks.forEach((t) => {
      if (t.repeat > 1 && t.atom.kind !== 'rest')
        warn(
          `!${t.repeat} on a card with one channel (map=midi(${channel})): each note goes out ${t.repeat.toLocaleString('en')} times on it, at once — leave out the !${t.repeat}`,
          t.span,
        );
    });
  }
  // a table of sections nothing selects: every section stays on, so every part plays all the time
  for (const table of new Set(sections.values()))
    if (![...decls.values()].some((d) => d.over?.name === table)) {
      const names = [...sections].filter(([, t]) => t === table).map(([section]) => section);
      const st = decls.get(names[0])?.step;
      const clock = st?.kind === 'driven' ? st.driver.name : 'bar';
      warn(
        `&${table} declares sections (${names.map((n) => '&' + n).join(' ')}), and nothing selects them: every part plays all the time. A selector reads the table and switches them, a step of the form at a time: &song over=&${table} step=&${clock}/16 0 [0,1]`,
        decls.get(table)!.span,
      );
    }
  // a degree or a shift that carries notes out of hearing: they are dropped (above 20 kHz), or climb a lap of the grid for every turn
  // (the limit counts grid steps, so it grows with the biggest grid's cycle: a 1200 step grid has far more steps to an octave)
  const farDegrees = Math.max(12, ...[...cells.values()].filter((c) => c.root).map((c) => c.cycle)) * FAR_OCTAVES;
  for (const c of cells.values()) {
    const d = decls.get(c.name);
    if (!d || c.implicit) continue;
    const toks = d.braid.kind === 'list' ? d.braid.tokens : [];
    c.units.forEach((u, i) => {
      const a = u.atom;
      if (a.kind !== 'ref' || !a.values || Math.abs(a.values.add) <= farDegrees) return;
      const moved = cells.get(a.name);
      warn(
        `degree(${moved?.lambda ? '&( … )' : '&' + a.name}, ${a.values.add}) moves it ${Math.abs(a.values.add).toLocaleString('en')} steps, over a hundred octaves: ${a.values.add > 0 ? 'its notes land above 20 kHz and are dropped' : 'its notes fall below hearing'}, nothing plays`,
        toks[i]?.span ?? c.span,
      );
    });
    const laps = Math.abs(c.shift) / Math.max(1, c.units.length);
    if (laps > FAR_LAPS)
      warn(
        `shift=${c.shift} turns ${c.lambda ? 'an unnamed cell &( … )' : '&' + c.name} about ${Math.round(laps).toLocaleString('en')} laps, and every lap climbs a lap of the grid: its notes leave hearing`,
        d.paramSpans?.shift ?? d.span,
      );
  }
}

/** A degree this many octaves of the grid (its cycle a time) moves a note out of hearing for any voice. */
const FAR_OCTAVES = 100;
/** A shift past this many laps of its braid climbs past twenty octaves. */
const FAR_LAPS = 20;

/** A grid's period as written: a whole number, or the simplest fraction within a millionth (3/2, 5/4). */
/** The start of the warning on a ramp that names no end (#1030): Migrate writes `edge` where it is said. */
export const OPEN_RAMP = "a ramp's ends";

/** A ramp that ends where it starts: its first and last steps the same plain number, so its seam is level either way. */
function closes(d: CellDecl): boolean {
  if (d.braid.kind !== 'list' || !d.braid.tokens.length) return false;
  const ts = d.braid.tokens;
  const [a, b] = [ts[0]!, ts[ts.length - 1]!];
  const plain = (t: typeof a) => t.atom.kind === 'note' && t.chance == null;
  return plain(a) && plain(b) && a.atom.kind === 'note' && b.atom.kind === 'note' && a.atom.value === b.atom.value && a.atom.alter === b.atom.alter;
}

export function ratioText(r: number): string {
  if (Number.isInteger(r)) return String(r);
  for (let q = 2; q <= 1000; q++) {
    const p = Math.round(r * q);
    if (Math.abs(p / q - r) < 1e-6) return `${p}/${q}`;
  }
  return String(r);
}

/** A step as written, from its parts: `8n`, `&m:beat*2`, `&bar/2`, `cycle(&x)`, `84` (a rate in steps a second), for a message. */
function stepWritten(st: StepSpec): string {
  const chain = (ops: readonly { readonly op: '×' | '÷'; readonly n: number }[]) => ops.map((o) => `${o.op === '×' ? '*' : '/'}${o.n}`).join('');
  if (st.kind === 'tap') return `${st.meter ? `&${st.meter.name}:` : ''}${st.tap.written}${chain(st.chain)}`;
  if (st.kind === 'driven') return `${st.cycle ? `cycle(&${st.driver.name})` : `&${st.driver.name}`}${chain(st.chain)}`;
  if (st.kind === 'rate') return `${st.perSecond}`;
  return st.name;
}
