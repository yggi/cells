/** Phase 3: who plays what — kits, the sound card's channels, MIDI cards' channels, mixes expanded (instruments, sends), voices marked. */
import type { Binding, CellDecl, Ref, Span, StylePoint, StyleSpec } from '../ast';
import { DOUGH_SOURCES } from '../dough-params';
import { inputOf, soundOf } from '../sounds';
import { ATTRIBUTES, memberParams, VOICE_MAKERS, VOICE_PARAMS } from '../attributes';
import { isMidiCard, type MidiDest, type Output, type ResolvedCell } from '../program';
import type { Cells, Ctx } from './context';
import { notesCells, type Typed } from './sorts';
import { noSound } from './band';
import { refsOf } from '../readers';

/**
 * A sound card's entry, named by the cells its term names (`&crackle * &vinyl * .04` is `crackle*vinyl`), a cell written in
 * place (`&(map=adsr …)`, named `λ…`) left out: a stem's name.
 */
const entryLabel = (b: Binding) => [...b.pitches.map((t) => t.ref.name), b.voice.name].filter((n) => !n.startsWith('λ')).join('*') || b.voice.name;

/** Marks kits and voices on a copy of the cells it is given; returns it with the sound card's bindings. */
export function bindVoices(ctx: Ctx, decls: ReadonlyMap<string, CellDecl>, given: Cells, typed: Typed) {
  const isNotes = notesCells(ctx, decls);
  const { error, warn, unknownCell } = ctx;
  const cells = new Map(given);
  // ---- voices: the signal of every binding (the factor that is a sound: algebra.ts), and cells with sound parameters.
  // A cell made only of &refs to voices is a kit: numbers pick a voice.
  // (a line's own parameters, legato=, make no member: memberParams)
  const hasParams = (n: string) => memberParams(decls.get(n)?.params ?? {});
  const isKit = (c: ResolvedCell) => c.units.length > 0 && c.units.every((u) => u.atom.kind === 'ref' && hasParams(u.atom.name));
  for (const c of [...cells.values()]) if (!c.voice && !c.root && isKit(c)) cells.set(c.name, { ...c, kit: true });
  // ---- the sound card: cells with map=sample; their entries are channels (mix cells)
  const sinks = [...cells.values()].filter((c) => c.sink);
  for (const [name, d] of decls) {
    const c = cells.get(name);
    if (c && !c.mix && !c.sum && !isMidiCard(c) && c.map?.kind !== 'role' && c.units.some((u) => u.atom.kind === 'mix'))
      error(c.sink ? `A sound card's channels are all mixes: [left …] [right …], or &left &right` : `A mix is one chord of sounds: &${name} [&a * &v, &b * &w]`, d.span);
  }
  type Gathered = {
    b: Binding;
    span: Span;
    gains: [number, number];
    via: Set<string>;
    parts: Output['parts'][number][];
    through: Set<string>;
    /** Played, but not heard: a mix that only excites a resonator or feeds a tape (a send). */
    silent?: boolean;
    /** The MIDI cards' entries it goes out on. */
    midi?: MidiDest[];
    /** Its level at each mix cell's output it goes through, by the way it goes there (each way once, however often the card plays that mix). */
    mixes?: Map<string, Map<string, number>>;
  };
  /** A sound's level at each mix cell it goes through (`at`, aligned with `through`), each way below the mix counted once. */
  const reach = (g: Gathered, through: readonly string[], at: readonly number[], route: readonly string[]) => {
    through.forEach((m, i) => {
      const ways = ((g.mixes ??= new Map()).get(m) ?? g.mixes.set(m, new Map()).get(m))!;
      ways.set(route.slice(i).join('/'), at[i]!);
    });
  };
  /**
   * A mix used like a voice (an instrument: `[&(map=adsr …) * &saw]`) distributes:
   * the pitches, volumes and gain acting on it act on each of its voices.
   */
  const expand = (
    b: Binding,
    through: readonly string[] = [],
    at: readonly number[] = [],
    route: readonly string[] = [],
  ): { b: Binding; through: readonly string[]; at: readonly number[]; route: readonly string[] }[] => {
    const v = cells.get(b.voice.name);
    if (!v?.mix || v.sink) return [{ b, through, at, route }];
    if (through.includes(v.name) || through.length > 16) {
      error(`&${v.name} plays itself through its mixes`, v.span);
      return [];
    }
    // (an instrument's head with a loop= of its own, `&hook loop=D3 [&sawA * .5, &sawB * .5]`: the reference of its
    // first voice, every voice moved by the same interval, their intervals as written: decision 123 item 4, #1085)
    const own = decls.get(v.name)?.step;
    const first = own?.whole && own.kind !== 'driven' ? firstVoice(v.name) : null;
    const moved = first && first.freq > 0 && v.freq > 0 ? 12 * Math.log2(v.freq / first.freq) : 0;
    // (its level at each mix it goes through: at an outer one, times the gain it has in this one)
    return v.mix.flatMap((inner, k) =>
      expand(
        lockedBy(v, b, {
          voice: inner.voice,
          pitches: [...b.pitches, ...inner.pitches],
          offset: b.offset + inner.offset + moved,
          gain: b.gain * inner.gain,
          ...(b.locks ? { locks: b.locks } : {}),
        }),
        [...through, v.name],
        [...at.map((x) => x * inner.gain), inner.gain],
        [...route, `${v.name}#${k}`],
      ),
    );
  };
  /** A binding `b` expanded through `mix`: where the mix locks what it plays to a table (snap=, #1246), it holds the lock. */
  const lockedBy = (mix: ResolvedCell, outer: Pick<Binding, 'pitches' | 'offset'>, b: Binding): Binding =>
    mix.snap === undefined || !mix.over
      ? b
      : {
          ...b,
          locks: [
            ...(b.locks ?? []),
            { table: mix.over, tableShift: mix.overShift, snap: mix.snap, ...(mix.snapFrom ? { snapFrom: mix.snapFrom } : {}), at: outer.pitches.length, offset: outer.offset },
          ],
        };
  /** A mix cell's own bindings, each held by its lock (a channel, a send or a MIDI card's entry that names the mix). */
  const ownBindings = (mix: ResolvedCell): readonly Binding[] => mix.mix!.map((b) => lockedBy(mix, { pitches: [], offset: 0 }, b));
  /** The first voice a mix plays, through its mixes. */
  const firstVoice = (name: string, depth = 0): { freq: number } | null => {
    const c = cells.get(name);
    if (!c || depth > 16) return null;
    if (!c.mix || c.sink) return c;
    const inner = c.mix[0];
    return inner ? firstVoice(inner.voice.name, depth + 1) : null;
  };
  const gathered = new Map<string, Gathered>();
  /** Each sound a mix plays, and the instruments it plays it through, once for each way (an instrument's parameters, decision 067). */
  const playings = new Map<string, (readonly string[])[]>();
  const played = (voice: string, through: readonly string[]) => {
    if (!playings.has(voice)) playings.set(voice, []);
    playings.get(voice)!.push(through);
  };
  const termKey = (b: Binding) =>
    [b.voice.name, b.offset, ...b.pitches.map((t) => `${t.sign}${t.ref.name}${JSON.stringify(t.ref.pick)}${t.ref.shift}`), ...(b.locks ? [JSON.stringify(b.locks)] : [])].join('|');
  // (played through an instrument with sound parameters of its own, a module after its voices, it is another output
  // from the same product played without it: decision 067)
  const stageKey = (through: Iterable<string>) => {
    const stages = [...through].filter((n) => {
      const d = decls.get(n);
      return !!d && [...Object.keys(d.params), ...Object.keys(d.paramCells ?? {}), ...Object.keys(d.paramClocks ?? {})].some((k) => VOICE_PARAMS.has(k));
    });
    return stages.length ? `|through:${stages.join(',')}` : '';
  };
  for (const sink of sinks) {
    const d = decls.get(sink.name)!;
    const channels = sink.units;
    if (channels.length === 0 || channels.length > 2) {
      error(`The sound card takes one channel (mono) or two (left, right): &${sink.name} map=sample &left &right`, d.span);
      continue;
    }
    channels.forEach((u, ch) => {
      // a channel is a mix cell (&left), or a mix written in place on the sound card itself
      const inPlace = u.atom.kind === 'mix' ? typed(u.atom) : null;
      // (notes with their levels named as a channel, with no voice: typed as its own product, which says what is missing, decision 087)
      const notesOwn = u.atom.kind === 'ref' && isNotes(u.atom.name) ? decls.get(u.atom.name)?.braid : undefined;
      if (notesOwn?.kind === 'list' && notesOwn.tokens[0]?.atom.kind === 'mix') {
        typed(notesOwn.tokens[0].atom);
        return;
      }
      const mix = u.atom.kind === 'ref' ? cells.get(u.atom.name) : inPlace ? sink : undefined;
      const bindings = inPlace ?? (u.atom.kind === 'ref' && mix?.mix && !mix.sink ? ownBindings(mix) : null);
      if (!mix || !bindings) {
        // (a cell whose line failed: its own error says why)
        if (u.atom.kind === 'ref' && ctx.broken.has(u.atom.name)) return;
        error(
          u.atom.kind === 'ref' && mix?.map?.kind === 'role' ? noSound(u.atom.name) : `A channel of the sound card is a mix: &mix, or [&theme * &lead] written in place`,
          d.span,
        );
        return;
      }
      for (const { b, through, at, route, top, index } of bindings.flatMap((x, index) => expand(x).map((e) => ({ ...e, top: x, index })))) {
        const key = termKey(b) + stageKey(through);
        let g = gathered.get(key);
        // (the built-in card is in no line: what is said about a sound it hears is said on the sound's own line)
        const span = sink.implicit ? top.voice.span : mix.span;
        if (!g) gathered.set(key, (g = { b, span, gains: [0, 0], via: new Set(), parts: [], through: new Set() }));
        // (a channel that is a mix cell is one it goes through too, at its gain there)
        if (inPlace) reach(g, through, at, route);
        else reach(g, [mix.name, ...through], [b.gain, ...at], [`${mix.name}#${index}`, ...route]);
        for (const t of through) g.through.add(t);
        played(b.voice.name, through);
        // mono: one channel feeds both sides
        const part: [number, number] = channels.length === 1 ? [b.gain, b.gain] : ch === 0 ? [b.gain, 0] : [0, b.gain];
        g.gains[0] += part[0];
        g.gains[1] += part[1];
        g.parts.push({ mix: mix.name, sink: sink.name, gains: part, entry: { channel: ch, index, label: entryLabel(top) } });
        g.via.add(mix.name).add(sink.name);
      }
    });
  }
  // a stream read through a kit (&drums over=&kit) is a signal: the kit is its voice,
  // the stream the term that starts notes (its numbers pick the drum)
  const throughKit = (name: string) => {
    const t = decls.get(name)?.over?.name;
    return t && cells.get(t)?.kit ? t : null;
  };
  // sends: a mix a resonator is excited by (excite=), or a sound tape records (write=), that no sound
  // card plays — its notes still play (into what it feeds), but it isn't heard itself
  {
    const heard = new Set([...gathered.values()].flatMap((g) => g.parts.map((p) => p.mix)));
    const sends = new Set<string>();
    for (const d of decls.values())
      for (const k of ['excite', 'write'] as const) {
        const m = d.params[k];
        if (typeof m === 'string' && cells.get(m)?.mix && !heard.has(m)) sends.add(m);
      }
    for (const name of sends) {
      const mix = cells.get(name)!;
      for (const { b, through, at, route, index } of ownBindings(mix).flatMap((x, index) => expand(x).map((e) => ({ ...e, index })))) {
        // (a tape head in it drives what it feeds directly — it isn't a note to play)
        if (typeof cells.get(b.voice.name)?.params.play === 'string') continue;
        const key = 'send:' + termKey(b) + stageKey(through);
        if (gathered.has(key) || [...gathered.values()].some((g) => termKey(g.b) + stageKey(g.through) === termKey(b) + stageKey(through))) continue;
        const g: Gathered = { b, span: mix.span, gains: [b.gain, b.gain], via: new Set([name]), parts: [], through: new Set(through), silent: true };
        reach(g, [name, ...through], [b.gain, ...at], [`${name}#${index}`, ...route]);
        gathered.set(key, g);
        played(b.voice.name, through);
      }
    }
  }
  // MIDI cards (map=midi): their entries are channels, in order (or all on one), each a mix written in place, a mix
  // cell, or a pattern read through a kit; ~ skips a channel. What a card names goes out as notes on its channel; a
  // binding a sound card plays too is the same output (heard and sent), one only a MIDI card names is sent, and heard there (decision 064).
  const cards = [...cells.values()].filter((c) => isMidiCard(c));
  for (const card of cards) {
    const d = decls.get(card.name)!;
    const map = card.map as Extract<ResolvedCell['map'], { kind: 'midi' }>;
    if (d.step) error(`A MIDI card doesn't turn: leave out ${d.step.whole ? 'loop' : 'step'}= (&${card.name} map=midi …)`, d.step.span);
    const toks = d.braid.kind === 'list' ? d.braid.tokens : [];
    const bad = card.units.findIndex((u) => u.subdivide !== 1 || u.elongate !== 1);
    if (bad >= 0) {
      error(`A MIDI card's entries are channels: x!n repeats one on n channels, but * and @ mean nothing here`, toks[bad]?.span ?? d.span);
      continue;
    }
    const count = card.units.reduce((n, u) => n + u.repeat, 0);
    if (map.channel === null && count > 16) {
      error(`A MIDI card has 16 channels, and &${card.name} names ${count}: ~ skips one, map=midi(10) puts them all on one`, d.span);
      continue;
    }
    if (count === 0) warn(`&${card.name} is a MIDI card with no channels: write what goes on each, map=midi [&theme * &reed] ~ &groove`, d.map!.span);
    let at = 0;
    card.units.forEach((u, i) => {
      const span = toks[i]?.span ?? d.span;
      const first = at;
      at += u.repeat;
      if (u.atom.kind === 'rest') return;
      let entry: { bindings: readonly Binding[]; mix: string | null };
      if (u.atom.kind === 'mix') entry = { bindings: card.chords?.[i] ?? [], mix: null };
      else if (u.atom.kind === 'ref') {
        const name = u.atom.name;
        const c = cells.get(name);
        if (!c) return;
        const alone = { voice: { name, pick: u.atom.pick, shift: u.atom.shift, span }, pitches: [], offset: 0, gain: 1 };
        if (c.mix && !c.sink) entry = { bindings: ownBindings(c), mix: name };
        else if (throughKit(name) || c.voice || c.kit) entry = { bindings: [alone], mix: null };
        else {
          error(
            c.map?.kind === 'role'
              ? noSound(name)
              : isMidiCard(c)
                ? `&${name} is a MIDI card: a card's entries are what it sends (a mix, a mix cell, a pattern read through a kit), not another card — name &${name}'s entries here`
                : `&${name} is a melody without a voice: a MIDI channel plays notes on a voice, [&${name} * &voice]`,
            span,
          );
          return;
        }
      } else {
        error(`A MIDI card's entries are channels: a mix ([&theme * &reed]), a mix cell, a pattern read through a kit, or ~ to skip one`, span);
        return;
      }
      const { bindings: named, mix } = entry;
      for (let k = 0; k < u.repeat; k++) {
        const channel = map.channel ?? first + k + 1;
        for (const { b, through } of named.flatMap((x) => expand(x))) {
          const key = termKey(b) + stageKey(through);
          let g = gathered.get(key) ?? [...gathered.values()].find((x) => termKey(x.b) === key);
          if (!g) gathered.set(key, (g = { b, span: card.span, gains: [0, 0], via: new Set(), parts: [], through: new Set() }));
          for (const t of through) g.through.add(t);
          played(b.voice.name, through);
          (g.midi ??= []).push({ card: card.name, mix, channel, port: map.port, gain: b.gain });
          g.via.add(card.name);
          if (mix) g.via.add(mix);
        }
      }
    });
  }
  const bindings = [...gathered.values()].map((g) => {
    const kit = throughKit(g.b.voice.name);
    return kit ? { ...g, b: { ...g.b, voice: { name: kit, pick: null, shift: 0, span: g.b.voice.span }, pitches: [{ ref: g.b.voice, sign: 1 as const }, ...g.b.pitches] } } : g;
  });
  // a read head of a sound tape (write= a mix) is sound already: in a mix it's a return, not a voice
  const soundHead = (name: string) => {
    const h = cells.get(name);
    const t = h && typeof h.params.play === 'string' ? cells.get(h.params.play) : undefined;
    const src = t && typeof t.params.write === 'string' ? cells.get(t.params.write) : undefined;
    return !!src?.mix && !src.sink;
  };
  for (const { b } of bindings) {
    const v = cells.get(b.voice.name);
    if (v && !v.root && !v.kit && !soundHead(v.name) && !b.pitches.some((t) => t.ref.name === v.name)) cells.set(v.name, { ...v, voice: true });
  }
  for (const [name, d] of decls) {
    const c = cells.get(name);
    if (!c) continue;
    if (c.map?.kind === 'table' && !decls.has(c.map.table)) unknownCell(c.map.table, d.map!.span);
    // (a base= the parser couldn't resolve names no cell: parser/base.ts left it here to be said once, as any unknown)
    if (d.base && !decls.has(d.base.name)) unknownCell(d.base.name, d.base.span);
    // (a style= that names no cell: styles.ts skips it, and it is said here, once, as any unknown)
    if (d.style) for (const r of styleRefs(d.style)) if (!decls.has(r.name)) unknownCell(r.name, r.span);
    if (d.about) {
      if (!c.note) error('about= belongs on a note: a cell with a label= and nothing else', d.about[0].span);
      for (const r of d.about) if (!decls.has(r.name)) unknownCell(r.name, r.span);
    }
    if (!c.voice) continue;
    const src = d.params.s;
    if (src !== undefined && !(String(src) in DOUGH_SOURCES) && soundOf(src) === null && inputOf(src) === null)
      error(`Unknown sound '${src}' (${Object.keys(DOUGH_SOURCES).join(', ')})`, d.paramSpans.s ?? d.span);
    if (src !== undefined && d.braid.kind !== 'blank')
      warn(`s=${src} plays ${soundOf(src) !== null ? 'a recording' : inputOf(src) !== null ? 'a live input' : 'a built-in waveform'}; the braid is ignored`, d.paramSpans.s);
    // (#425: a voice by its own sound parameters whose braid names a voice — a voice's braid is its waveform, and a voice
    // is no waveform; the mix of it is an instrument, decision 067)
    const own = Object.keys(d.params).find((k) => VOICE_MAKERS.has(k));
    const named = src === undefined && own ? refsOf(c).find((n) => n !== name && (cells.get(n)?.voice || cells.get(n)?.kit)) : undefined;
    if (named)
      warn(
        `&${name}'s braid names &${named}, a voice: a voice's braid is its waveform, and a voice is none, so &${named} isn't heard. To play it through &${name}'s ${own}=, write the mix: &${name} … [&${named}]`,
        d.span,
      );
    for (const [k, v] of Object.entries(d.params)) if (ATTRIBUTES[k]?.value === 'number' && typeof v !== 'number') error(`${k}= takes a number`, d.paramSpans[k]);
    // a voice by its sound parameters, written as a clock: say which parameter made it one
    const made = Object.keys(d.params).find((k) => VOICE_MAKERS.has(k));
    const why = made ? ` (${made}= makes &${name} a voice; a meter takes none)` : '';
    if (d.step?.kind === 'driven' || d.step?.kind === 'tap') error(`A voice moves at a rate — its pitch, like loop=C4${why}`, d.step.span);
    else if (d.step && !d.step.whole) error(`A voice's pitch is loop= (one turn of its braid per cycle): loop=C4${why}`, d.step.span);
  }
  return { cells: cells as Cells, sinks, cards, bindings, soundHead, playings: playings as ReadonlyMap<string, readonly (readonly string[])[]> };
}
export type Bound = ReturnType<typeof bindVoices>;

/** The cells a style= names: its ends' cells (or their mixes' terms), and its curve. */
export function styleRefs(s: StyleSpec): Ref[] {
  const of = (p: StylePoint): Ref[] => (p.kind === 'cell' ? [p.ref] : p.terms.map((t) => t.ref));
  return [...(s.set ? s.set.flatMap((m) => of(m.point)) : of(s.from)), ...(s.to ? of(s.to) : []), ...(s.curve ? [s.curve] : [])];
}
