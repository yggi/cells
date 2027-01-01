/** Phase 6: the outputs — one per voice binding, articulated (the finest stepping term starts notes; the coarser ones hold, and hold or ramp terms bend or shape them). */
import { pickLabel, type Atom, type CellDecl, type Pick, type Span } from '../ast';
import { leaves } from '../subseq';
import { adsrOf, balance, pickedUnits, pickProblem, pickSteps, type Clock, type MixLevels, type Output, type Place, type ResolvedCell, type Ring } from '../program';
import { IMPLICIT } from './tables';
import { SENT_PARAMS, VOICE_PARAMS } from '../attributes';
import type { Bound } from './bindings';
import type { Cells, Ctx } from './context';
import { inputOf, soundOf } from '../sounds';

/** What a voice multiplied by another may have (decision 156): its wave, its pitch's shape and its modulation. */
const RINGS: ReadonlySet<string> = new Set(['s', 'pitch', 'fm', 'index', 'ratio']);

export function outputsOf(ctx: Ctx, decls: ReadonlyMap<string, CellDecl>, cells: Cells, clocks: ReadonlyMap<string, Clock>, { sinks, cards, bindings, soundHead }: Bound) {
  const { parsed, error, warn, unknownCell } = ctx;
  const rampedLeads = new Set<string>();
  // (the parts the gates play, what each reads for its notes: a part a score rests is a tacet)
  const partsOfGates = new Set([...decls.values()].flatMap((d) => (d.gate ? [d.gate.notes, d.gate.plays, ...(d.gate.lines ?? []).flatMap((l) => [l.line, l.plays])] : [])));
  // ---- outputs: one per voice binding. Articulation (rule 2): the step= term
  // starts notes — of several, the finest (a melody over its harmony: the coarser
  // ones hold, as hold terms do); hold and ramp terms bend or shape them; terms that don't move hold. loop= is a rate like
  // step= (#1027's (a)): what decides is the reading, `loops`.
  const outputs: Output[] = [];
  const rings: Ring[] = [];
  const articulates = (c: ResolvedCell) => !!c.clock && !!decls.get(c.name)?.step && !c.loops;
  /** Steps a second (at the code's tempo): what "finer" compares. */
  const stepsPerSecond = (c: ResolvedCell) => (clocks.get(c.clock!)?.perSecond ?? 0) * c.rate;
  /** Of several terms that would start notes, the finest one; null when two share the finest rate. */
  const finest = <T extends { c: ResolvedCell }>(xs: T[]): T | null => {
    const by = [...xs].sort((a, b) => stepsPerSecond(b.c) - stepsPerSecond(a.c));
    const [a, b] = [stepsPerSecond(by[0].c), stepsPerSecond(by[1].c)];
    return a - b > 1e-9 * Math.max(a, b) ? by[0] : null;
  };
  /** A balance, then each instrument's `pan=` after it (decision 067: in series). */
  const panned = (own: readonly [number, number], through: Iterable<string>): [number, number] => {
    let [l, r] = own;
    for (const n of through) {
      const [a, b] = balance(cells.get(n)?.params.pan);
      [l, r] = [l * a, r * b];
    }
    return [l, r];
  };
  for (const { b, span, gains, via, parts, through, silent, midi, hops, dials, fixed, keyed } of bindings) {
    /** Its level at each mix and into each place it goes through, summed over the ways it goes there, its own pan up to the first. */
    const atMixes = (pl: number, pr: number) => {
      const mixes = new Map<string, MixLevels[number]>();
      const places = new Map<string, Place>();
      for (const { into, ...h } of hops.values()) {
        const [l, r] = h.after ? h.gains : [h.gains[0] * pl, h.gains[1] * pr];
        const key = `${h.after ?? 0}|${h.mix}|${h.read ?? ''}`;
        const was = (into ? places.get(h.mix) : mixes.get(key))?.gains ?? [0, 0];
        const gains = [was[0] + l, was[1] + r] as const;
        if (into) places.set(h.mix, { mix: h.mix, gains });
        else mixes.set(key, { ...h, gains });
      }
      return { ...(mixes.size ? { mixes: [...mixes.values()] } : {}), ...(places.size ? { places: [...places.values()] } : {}) };
    };
    // (a head's read, a resonator ringing: moved by levels, it is the sound times them; a pitch or an envelope is a note's)
    const factors = b.pitches.map((t) => ({ t, c: cells.get(t.ref.name) }));
    const swells = factors.every(({ t, c }) => !!c && !t.inSum && t.sign > 0 && (['amp', 'db', 'lin'].includes(c.map?.kind ?? '') || !!c.sum)) && !b.offset;
    const swelling = () => factors.map(({ t }) => ({ cell: t.ref.name, pick: t.ref.pick, shift: t.ref.shift, sign: 1 as const }));
    const known = (r: { name: string; span: Span }) => {
      if (decls.has(r.name)) return true;
      unknownCell(r.name, r.span);
      return false;
    };
    if (![b.voice, ...(b.ring ? [b.ring] : []), ...b.pitches.map((t) => t.ref)].every(known)) continue;
    // (a term whose line failed, or that uses one: its own error says why; nothing more about this product)
    if ([b.voice, ...(b.ring ? [b.ring] : []), ...b.pitches.map((t) => t.ref)].some((r) => ctx.broken.has(r.name))) continue;
    // a moving pan= is read at each note's start (#696): a sound that rings without notes, a resonator alone or a tape's
    // read head, has none to read it at
    const unread = (name: string) => {
      if (cells.get(name)?.paramCells.pan)
        warn(
          `&${name}'s pan= moves, but it is read at each note's start, and &${name} rings without notes here: it sits in the centre (write a number)`,
          decls.get(name)?.paramSpans.pan ?? b.voice.span,
        );
    };
    const voice = cells.get(b.voice.name);
    if (!voice) continue;
    // (two voices multiplied, decision 156: two waves and no more, so the product is the same whichever is written first;
    // what acts on the sound goes on the mix it is in)
    if (b.ring) {
      const two = [voice, cells.get(b.ring.name)!];
      const bad = two.flatMap((c) => {
        const d = decls.get(c.name);
        const own = [...Object.keys(c.params), ...Object.keys(c.paramCells)].find((k) => VOICE_PARAMS.has(k) && !RINGS.has(k));
        const two = `&${voice.name} * &${b.ring!.name}`;
        const why = d?.env
          ? `an env=: multiply the two by it ([&e * ${two}])`
          : own === 'gain'
            ? `a gain=: multiply the two by it ([${two} * .5])`
            : own !== undefined
              ? `${own}=: write it on the mix they are in (&x ${own}=… [${two}])`
              : d?.pitch
                ? `a pitch=: add it to the notes it plays ((&notes + &${d.pitch.name}) * ${two})`
                : soundHead(c.name) || soundOf(c.params.s) !== null || inputOf(c.params.s) !== null
                  ? 'a recording or a live input'
                  : null;
        return why ? [`${two} multiplies two waves, sample by sample, and &${c.name} has ${why}`] : [];
      })[0];
      if (bad) {
        error(bad, b.ring.span);
        continue;
      }
    }
    // a sound tape's read head in a mix, or a resonator no note strikes there (heard ringing: from a hand, a neighbour, what
    // drives it): sound already, at these levels, times what moves them
    const head = soundHead(voice.name);
    if (head && !swells) {
      const t = factors.find((x) => !x.c || x.c.map?.kind === 'adsr' || !['amp', 'db', 'lin'].includes(x.c.map?.kind ?? ''))?.t ?? b.pitches[0];
      error(
        `&${voice.name} is a read head, sound already: a level multiplies it (map=amp, a ramp), and it has no pitch or note of its own for ${t ? `&${t.ref.name}` : 'a number added'} to move`,
        t?.ref.span ?? b.voice.span,
      );
      continue;
    }
    if (head || (typeof voice.params.body === 'string' && swells && !factors.some((x) => articulates(x.c!)))) {
      unread(voice.name);
      // (its pan= in the gains and in each part, so muting a mix takes its share away at the same balance)
      const own = balance(voice.params.pan);
      const [pl, pr] = through.size ? panned(own, through) : own;
      rings.push({
        cell: voice.name,
        ...(head ? { tape: voice.params.play as string } : {}),
        levels: swelling(),
        gains: [gains[0] * pl, gains[1] * pr],
        parts: parts.map((x) => ({ ...x, gains: [x.gains[0] * pl, x.gains[1] * pr] as [number, number] })),
        through: [...through],
        ...atMixes(own[0], own[1]),
      });
      continue;
    }
    // (a kit is played by a pattern read through it, or as a gate's receiver, picked by its trigger)
    const gateNotes = [...via, ...through]
      .flatMap((n) => {
        const g = cells.get(n)?.gate;
        return g ? (g.lines?.map((l) => l.plays) ?? [g.plays]) : [];
      })
      .find((n) => b.pitches.some((t) => t.ref.name === n));
    // (the term that reads the kit: its numbers pick the member, decision 029; the rest of the product acts on it)
    const kitRead = voice.kit ? b.pitches.find((t) => decls.get(t.ref.name)?.over?.name === voice.name || t.ref.name === gateNotes) : undefined;
    if (voice.kit && !kitRead) {
      error(`A kit is a table of voices: read the pattern through it, &drums over=&${voice.name}, and mix &drums`, b.voice.span);
      continue;
    }
    if (voice.root) {
      error(`&${voice.name} is a grid, not a voice`, b.voice.span);
      continue;
    }
    if (b.voice.pick || b.voice.shift) {
      error(`Pick or shift the melody, not the voice: &theme[0] * &${voice.name}`, b.voice.span);
      continue;
    }
    if (decls.get(voice.name)?.step?.kind === 'driven' || decls.get(voice.name)?.step?.kind === 'tap') {
      error(`&${voice.name} moves with step=&…, so it can't be a voice: a voice moves at a rate, its pitch (loop=C4)`, b.voice.span);
      continue;
    }
    if (!voice.params.s && voice.freq < 20)
      warn(
        `&${voice.name} loops at ${+voice.freq.toFixed(2)} Hz, below hearing — is it a pitch? Then leave out its sound parameters: (&theme + &${voice.name}) * &lead`,
        b.voice.span,
      );
    // the voice's own env= (a volume) and pitch= (added, as in a pitch sum) join every product it's in
    const own = [
      ...(voice.env ? [{ ref: decls.get(voice.name)!.env!, sign: 1 as const, inSum: false }] : []),
      ...(voice.pitch ? [{ ref: decls.get(voice.name)!.pitch!, sign: 1 as const, inSum: true }] : []),
    ];
    const moved = b.pitches.find((t) => t.ref.transpose || t.ref.degree);
    if (moved?.ref.transpose)
      error(`&${moved.ref.name}^$${moved.ref.transpose}: transposing (^$) is for braids — in a mix, add pitch: &${moved.ref.name} + ${moved.ref.transpose}`, moved.ref.span);
    else if (moved)
      error(
        `&${moved.ref.name}^${moved.ref.degree}: moving by degrees (^) is for braids — in a mix, write a cell that plays it: &u step=&bar &${moved.ref.name}^${moved.ref.degree}`,
        moved.ref.span,
      );
    // a read head plays its tape: what the tape's write head recorded, retimed through the tape
    const tapeOf = new Map<unknown, NonNullable<Output['tape']>>();
    const terms = [...b.pitches, ...own]
      .map((t) => {
        let c = cells.get(t.ref.name)!;
        const tp = c && typeof c.params.play === 'string' ? cells.get(c.params.play) : undefined;
        const src = tp && typeof tp.params.write === 'string' ? cells.get(tp.params.write) : undefined;
        if (c && tp && src) {
          tapeOf.set(t, {
            head: c.name,
            tape: tp.name,
            at: typeof c.params.at === 'number' ? c.params.at : 0,
            length: typeof tp.params.length === 'number' ? tp.params.length : 0,
            erase: typeof tp.params.erase === 'number' ? Math.min(1, Math.max(0, tp.params.erase)) : 1,
          });
          c = src;
        }
        return { t, c };
      })
      .filter((x) => x.c);
    const voiced = terms.filter((x) => x.c.voice);
    if (voiced.length) {
      // (a braid at audio rate beside a sound reads as a pitch, FM: unless it plays as a voice in the piece,
      // then it is a sound here too)
      error(`Two sounds can't multiply (&${voiced[0].c.name} * &${voice.name}): &${voiced[0].c.name} plays as a voice — mix them with + or ,`, voiced[0].t.ref.span);
      continue;
    }
    // volume streams: map=amp cells in the product are levels, not pitches
    // amp: a volume; lin: a volume as a bare factor, a pitch inside a pitch sum (a smooth vibrato)
    const isEnvelope = (x: (typeof terms)[number]) => x.c.map?.kind === 'adsr';
    // (a sum of values, decision 079, is plain as ramp is: a level as a bare factor, decision 088)
    const isLevel = (x: (typeof terms)[number]) => x.c.map?.kind === 'amp' || x.c.map?.kind === 'db' || ((x.c.map?.kind === 'lin' || !!x.c.sum) && !x.t.inSum);
    const envelopes = terms.filter(isEnvelope);
    const pitches = terms.filter((x) => !isLevel(x) && !isEnvelope(x));
    const levels = terms.filter((x) => isLevel(x));
    if (envelopes.length > 1) {
      error(`One envelope per note: &${envelopes[0].c.name} and &${envelopes[1].c.name} both shape &${voice.name}`, envelopes[1].t.ref.span);
      continue;
    }
    const envBad = envelopes.find((x) => x.t.inSum || x.t.sign < 0);
    if (envBad) {
      error(`&${envBad.c.name} is an envelope (map=adsr): a volume, it multiplies — keep it out of pitch sums`, envBad.t.ref.span);
      continue;
    }
    const env = envelopes[0] ? adsrOf(envelopes[0].c) : null;
    const negLevel = levels.find((x) => x.t.sign < 0);
    if (negLevel) {
      error(`&${negLevel.c.name} is a volume (map=amp): it multiplies, it can't be subtracted`, negLevel.t.ref.span);
      continue;
    }
    // notes start on a pitch's steps; with none, on a volume stream's (a gate)
    let lead = pitches.filter((x) => articulates(x.c));
    const gate = lead.length === 0;
    if (gate) {
      // (a sum of values is read and strikes nothing, whatever its step=: said where it is all there is to start notes, #1344)
      const struck = levels.filter((x) => articulates(x.c));
      const read = struck.find((x) => x.c.sum);
      lead = struck.some((x) => !x.c.sum) ? struck.filter((x) => !x.c.sum) : struck;
      if (read && lead.includes(read))
        warn(
          `&${read.c.name} starts no notes on &${voice.name}: a sum in brackets ([7*&r], [&r + 2]) is a value that moves, not a step; a step struck as often as a cell says is written without the brackets, 7*&r`,
          read.t.ref.span,
        );
    }
    // (a ramp is a moving value; a line whose steps start notes holds them, so a ramp there is lost, or a melody (a line
    // over a table) becomes a volume: said where it is read, once a line, #1030's refinement 4: the onsets stay the
    // line's, the glide is the voice's. A swell that gates a voice alone is a volume, as meant)
    for (const x of lead)
      if (x.c.map?.kind === 'lin' && (!gate || x.c.over) && !rampedLeads.has(x.c.name)) {
        rampedLeads.add(x.c.name);
        warn(
          `&${x.c.name} is ramped and starts &${voice.name}'s notes: a line that starts notes holds its values, so the ramp ${gate ? 'turns it into a volume' : 'is dropped'}; for notes that glide, write glide= on &${voice.name}; for a value that moves under the notes, give the ramp no notes of its own (loop=, or a held clock) (#1030)`,
          x.t.ref.span,
        );
      }
    // pan= on the voice: its channel gains (a kit's members are placed note by note, in realize); then each instrument's
    // it plays through, a balance after the voice's (decision 067: in series)
    const [vl, vr] = voice.kit ? [1, 1] : balance(voice.params.pan);
    const [pl, pr] = panned([vl, vr], through);
    // (the scale locks it plays through, #1246: a term is inside each whose outer terms come before it; a kit's drums go past)
    const locks = voice.kit ? [] : (b.locks ?? []);
    const depthOf = (t: unknown) => {
      const i = b.pitches.indexOf(t as (typeof b.pitches)[number]);
      const d = i < 0 ? 0 : locks.filter((l) => l.at <= i).length;
      return d ? { depth: d } : {};
    };
    const term = (x: (typeof terms)[number]) => ({
      cell: x.c.name,
      pick: x.t.ref.pick,
      shift: x.t.ref.shift,
      sign: x.t.sign,
      ...(x.t === kitRead ? { picks: true as const } : {}),
      ...depthOf(x.t),
    });
    const common = {
      voice: voice.name,
      kit: voice.kit,
      ...(b.ring ? { ring: b.ring.name } : {}),
      ...(dials?.some((w) => w.length) ? { dials } : {}),
      ...(fixed?.size ? { fixed: [...fixed].sort() } : {}),
      ...(keyed ? { keyed } : {}),
      offset: b.offset,
      gains: [gains[0] * pl, gains[1] * pr] as const,
      parts: parts.map((x) => ({ ...x, gains: [x.gains[0] * pl, x.gains[1] * pr] as [number, number] })),
      select: [],
      ...(silent ? { silent: true } : {}),
      ...(midi?.length ? { midi } : {}),
      through: [...through],
      ...atMixes(vl, vr),
      envelope: env,
      envelopeCell: envelopes[0]?.c.name ?? null,
      via: [...via],
      span,
      ...(locks.length
        ? {
            locks: locks.map((l, k) => ({
              table: l.table,
              tableShift: l.tableShift,
              snap: l.snap,
              ...(l.snapFrom ? { snapFrom: l.snapFrom } : {}),
              offset: (locks[k + 1]?.offset ?? b.offset) - l.offset,
            })),
          }
        : {}),
    };
    // a voice alone (no pitch in its product but its own pitch=, nothing that starts notes): its own pitch, held as long
    // as the piece plays — the pitch identity, as a missing volume is 1 (decision 028)
    const ownTerms = new Set<unknown>(own);
    if (lead.length === 0 && !voice.kit && pitches.every((x) => ownTerms.has(x.t))) {
      outputs.push({
        id: `${voice.name}${b.ring ? `*${b.ring.name}` : ''}:${voice.name}:${b.voice.span.line}:${b.voice.span.col}`,
        ...common,
        cell: voice.name,
        pick: null,
        shift: 0,
        sign: 1,
        gate: false,
        drone: true,
        mods: pitches.map(term),
        levels: levels.map(term),
      });
      continue;
    }
    if (lead.length === 0) {
      // (a line stepped at an audio rate is a wave, no notes, #1044: say so where it is all there is to start them)
      const wave = [...pitches, ...levels].find(({ c }) => {
        const d = decls.get(c.name);
        return !!d?.step && !d.step.whole && !d.hold && d.map?.kind !== 'lin' && c.loops;
      });
      error(
        wave
          ? `Nothing starts notes on &${voice.name}: &${wave.c.name} turns 20 times a second or faster, so it is a wave, not notes: slow its step=, or repeat its steps (0!16 for 0) for one turn to last longer`
          : terms.length
            ? `Nothing starts notes on &${voice.name}: give a pitch or a volume (map=amp) step= timing (step=4n); hold and ramp terms only bend`
            : `&${voice.name} has nothing to play: a melody goes before it, like &melody * &${voice.name}`,
        span,
      );
      continue;
    }
    if (lead.length > 1) {
      const first = finest(lead);
      if (!first) {
        error(
          `Both &${lead[0].c.name} and &${lead[1].c.name} would start notes on &${voice.name}, at the same rate — make one coarser (it then holds under the other), or write hold on one (it then bends them)`,
          lead[1].t.ref.span,
        );
        continue;
      }
      lead = [first];
    }
    const { t, c: cell } = lead[0];
    const badPick = terms.find((x) => pickSteps(x.c, x.t.ref.pick) === null);
    if (badPick) {
      error(pickProblem(badPick.c, badPick.t.ref.pick), badPick.t.ref.span);
      continue;
    }
    if (pickSteps(cell, t.ref.pick) === 0) {
      error(`&${cell.name} has no steps to play`, t.ref.span);
      continue;
    }
    // (a melody of rests only, its splices and picks followed: &e ~, then &mel &e[0]; not a braid left free for a take;
    // not a performer's part, which a score rests on purpose, a tacet: &leadline step=1m ~, decision 063 §4)
    if (!tapeOf.has(t) && !partsOfGates.has(cell.name) && onlyRests(cells, cell, t.ref.pick))
      warn(`&${cell.name}${t.ref.pick ? pickLabel(t.ref.pick) : ''} plays only rests (~): nothing sounds on &${voice.name}`, t.ref.span);
    outputs.push({
      id: `${voice.name}${b.ring ? `*${b.ring.name}` : ''}:${cell.name}:${t.ref.span.line}:${t.ref.span.col}`,
      ...common,
      cell: cell.name,
      pick: t.ref.pick,
      shift: t.ref.shift,
      sign: t.sign,
      ...depthOf(t),
      gate,
      mods: pitches.filter((x) => x !== lead[0]).map(term),
      levels: levels.filter((x) => x !== lead[0]).map(term),
      ...(tapeOf.has(t) ? { tape: tapeOf.get(t)! } : {}),
    });
  }
  // (not when a line failed: that may be the sound card's own, and its error says what's wrong)
  // a voice only on MIDI cards: its sound isn't sent (MIDI carries notes, velocity and bends), said once for the piece
  const heardVoice = (v: string) => outputs.some((o) => o.voice === v && (o.parts.length || o.silent));
  const sentOnly = outputs.find(
    (o) =>
      o.midi &&
      !o.parts.length &&
      !o.silent &&
      !o.kit &&
      !heardVoice(o.voice) &&
      Object.keys(decls.get(o.voice)?.params ?? {}).some((k) => VOICE_PARAMS.has(k) && !SENT_PARAMS.has(k)),
  );
  if (sentOnly) {
    const d = decls.get(sentOnly.voice)!;
    // (its program, bank and controllers are sent: decision 125)
    const sound = Object.keys(d.params).filter((k) => VOICE_PARAMS.has(k) && !SENT_PARAMS.has(k));
    warn(
      `&${sentOnly.voice} is only on a MIDI card: its sound (${sound.map((k) => `${k}=`).join(' ')}) is heard here but isn't sent — MIDI carries its notes, velocity and bends; the device makes its own`,
      d.paramSpans[sound[0]] ?? d.span,
    );
  }
  if (sinks.length === 0 && cards.length === 0 && parsed.cells.length > 0 && !parsed.broken?.length)
    warn('Nothing plays yet — write a sound: a voice alone plays its own pitch (&a loop=A4), a melody plays on one ([&melody * &a])', IMPLICIT);
  // (one term heard two ways, straight and through a filter, is two outputs: each its own id, for its notes to say which)
  const times = new Map<string, number>();
  const named = outputs.map((o) => {
    const n = (times.get(o.id) ?? 0) + 1;
    times.set(o.id, n);
    return n > 1 ? { ...o, id: `${o.id}:${n}` } : o;
  });
  return { outputs: named, rings };
}

/** Whether a cell, as a pick takes it, holds rests and nothing else, its splices followed (a free braid waits for a take: no). */
function onlyRests(cells: Cells, c: ResolvedCell, pick: Pick | null, seen: readonly string[] = []): boolean {
  if (seen.includes(c.name) || c.frees.some((f) => f.key === 'braid')) return false;
  const idx = pickedUnits(c.units.length, pick, c.shift);
  if (!idx?.length) return false;
  const rest = (a: Atom): boolean => {
    if (a.kind === 'rest') return true;
    if (a.kind === 'seq') return leaves(a).every(rest);
    const child = a.kind === 'ref' ? cells.get(a.name) : undefined;
    return !!child && a.kind === 'ref' && onlyRests(cells, child, a.pick, [...seen, c.name]);
  };
  return idx.every((i) => rest(c.units[i].atom));
}
