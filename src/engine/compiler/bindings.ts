/** Phase 3: who plays what — kits, the sound card's channels, MIDI cards' channels, mixes expanded (instruments, sends), voices marked. */
import type { Binding, CellDecl, Ref, Span, StylePoint, StyleSpec } from '../ast';
import { DOUGH_SOURCES } from '../dough-params';
import { inputOf, soundOf } from '../sounds';
import { ATTRIBUTES, memberParams, VOICE_MAKERS, VOICE_PARAMS } from '../attributes';
import { balance, isMidiCard, type MidiDest, type MixLevels, type Output, type ResolvedCell } from '../program';
import { isPlace } from '../places';
import type { Cells, Ctx } from './context';
import { notesCells, type Typed } from './sorts';
import { noSound } from './band';
import { refsOf } from '../readers';
import { leaves } from '../subseq';

/**
 * A sound card's entry, named by the cells its term names (`&crackle * &vinyl * .04` is `crackle*vinyl`), a cell written in
 * place (`&(map=adsr …)`, named `λ…`) left out: a stem's name.
 */
const entryLabel = (b: Binding) => [...b.pitches.map((t) => t.ref.name), b.voice.name].filter((n) => !n.startsWith('λ')).join('*') || b.voice.name;

/** What says that a filter follows the note (decision 156). */
const KEYS = ['lpkey', 'hpkey', 'bpkey'] as const;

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
    if (c && !c.mix && !c.sum && !isMidiCard(c) && c.map?.kind !== 'role' && c.units.some((u) => leaves(u.atom).some((a) => a.kind === 'mix')))
      error(
        c.sink
          ? `A sound card's channels are all mixes: [left …] [right …], or &left &right`
          : `A mix is one chord of sounds: &${name} [&a * &v, &b * &w]. In a line of steps a bracket holds steps: numbers, voices and lines by name ([&a 9], [&a, &b]); a step struck as often as a cell says stands alone, 7*&r`,
        d.span,
      );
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
    /** Its level at each mix it goes through and into each place, by the way it goes there (each way once, however often the card plays that mix). */
    hops: Map<string, Hop>;
    /** For each mix whose filters follow the note (`lpkey=`, decision 156): what a note's interval from its voice's own pitch is multiplied by to give that of the note the mix is played at, as a ratio. */
    keyed?: Record<string, number>;
    /** The ways it goes on from the last place it came through. */
    ways?: Set<string>;
    /** The cells its level is read from, up to its first place, then from each on, alike on every way it goes; none where they differ. */
    dials?: readonly (readonly string[])[];
    /** The cells its level is read from where no renderer turns it. */
    fixed?: Set<string>;
  };
  type Hop = MixLevels[number] & { readonly into?: true };
  /** A mix on a sound's way: which of its entries the sound is, at what gain, and whether nothing outside acts on the notes it plays (a pitch, a level, a lock): then who reads the mix by its name hears the sound. */
  type Step = {
    readonly mix: string;
    readonly index: number;
    readonly gain: number;
    readonly bare: boolean;
    readonly dials?: readonly string[];
    /** What moves the note it is played at, in semitones: what a voice's offset has beyond it is its own place in the mix. */ readonly base?: number;
  };
  /**
   * A sound's way out through `steps` (the outermost first), from the inside: its level at each mix, measured from the
   * source or from the last place it came through (`isPlace`, decision 149), where it is summed with what else plays there
   * and begins again at 1. Returns its gains from there out of the outermost mix, and the way's name, from that place on.
   */
  const reach = (g: Gathered, steps: readonly Step[]): { gains: [number, number]; from: string; after: number } => {
    let [l, r] = [1, 1];
    let after = 0;
    let from = steps.length;
    const way = (i: number) =>
      steps
        .slice(i, from)
        .map((x) => `${x.mix}#${x.index}`)
        .join('/');
    const hop = (i: number, extra: Partial<Hop>) =>
      g.hops.set(`${after}|${extra.into ? '>' : ''}${steps[i]!.mix}|${way(i)}`, { mix: steps[i]!.mix, gains: [l, r], ...(after ? { after } : {}), ...extra });
    for (let i = steps.length - 1; i >= 0; i--) {
      const { mix, gain, bare } = steps[i]!;
      const c = cells.get(mix);
      [l, r] = [l * gain, r * gain];
      const [a, b] = balance(c?.params.pan);
      if (c && isPlace(c)) {
        hop(i, { into: true });
        [l, r] = [1, 1];
        after++;
        from = i;
      }
      [l, r] = [l * a, r * b];
      // (read as the mix sounds: what a module outside it does comes after)
      hop(i, bare && reads.has(mix) && !steps.slice(0, i).some((x) => isStage(x.mix)) ? { read: true } : {});
    }
    return { gains: [l, r], from: way(0), after };
  };
  // a stream read through a kit (&drums over=&kit) is a signal: the kit is its voice,
  // the stream the term that starts notes (its numbers pick the drum)
  const throughKit = (name: string) => {
    const t = decls.get(name)?.over?.name;
    return t && cells.get(t)?.kit ? t : null;
  };
  /**
   * A mix used like a voice (an instrument: `[&(map=adsr …) * &saw]`) distributes:
   * the pitches, volumes and gain acting on it act on each of its voices.
   */
  const expand = (b: Binding, steps: readonly Step[] = []): { b: Binding; steps: readonly Step[]; through: readonly string[] }[] => {
    const v = cells.get(b.voice.name);
    // (a product of two voices is one whichever is written or declared first: the lower carries the note, decision 156)
    if (b.ring) {
      const mixed = [b.voice, b.ring].find((r) => cells.get(r.name)?.mix || cells.get(r.name)?.kit || throughKit(r.name));
      if (mixed) {
        error(
          `&${b.voice.name} * &${b.ring.name} multiplies two voices, and &${mixed.name} is ${cells.get(mixed.name)?.mix ? 'a mix' : 'a kit'}: multiply the voices in it`,
          mixed.span,
        );
        return [];
      }
      // (at one pitch, by what each is, and at last by its place: the two sound alike then, L19)
      const key = (n: string): string => `${cells.get(n)?.voice ?? ''} ${JSON.stringify(cells.get(n)?.params ?? {})}`;
      const place = (n: string) => decls.get(n)?.span ?? b.voice.span;
      const [n, m] = [b.voice.name, b.ring.name];
      const first =
        (cells.get(m)?.freq ?? 0) - (cells.get(n)?.freq ?? 0) || (key(m) < key(n) ? -1 : key(m) > key(n) ? 1 : 0) || place(m).line - place(n).line || place(m).col - place(n).col;
      if (first < 0) return [{ b: { ...b, voice: b.ring, ring: b.voice }, steps, through: steps.map((x) => x.mix) }];
    }
    if (!v?.mix || v.sink) return [{ b, steps, through: steps.map((x) => x.mix) }];
    if (steps.some((x) => x.mix === v.name) || steps.length > 16) {
      error(`&${v.name} plays itself through its mixes`, v.span);
      return [];
    }
    // (an instrument's head with a loop= of its own, `&hook loop=D3 [&sawA * .5, &sawB * .5]`: the reference of its
    // first voice, every voice moved by the same interval, their intervals as written: decision 123 item 4, #1085)
    const own = decls.get(v.name)?.step;
    const first = own?.whole && own.kind !== 'driven' ? firstVoice(v.name) : null;
    const moved = first && first.freq > 0 && v.freq > 0 ? 12 * Math.log2(v.freq / first.freq) : 0;
    const bare = !b.pitches.length && !b.offset && !b.locks?.length;
    return v.mix.flatMap((inner, k) =>
      expand(
        lockedBy(v, b, {
          voice: inner.voice,
          pitches: [...b.pitches, ...inner.pitches],
          offset: b.offset + inner.offset + moved,
          gain: b.gain * inner.gain,
          ...(b.locks ? { locks: b.locks } : {}),
          ...(inner.ring ? { ring: inner.ring } : {}),
        }),
        [...steps, { mix: v.name, index: k, gain: inner.gain, bare, base: b.offset + moved, ...(inner.dials ? { dials: inner.dials } : {}) }],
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
  // the mixes read by name, beside the cards: by a resonator (excite=), a sound tape (write=), a compressor's key
  const reads = new Set<string>();
  for (const d of decls.values())
    for (const k of ['excite', 'write', 'compressorkey'] as const) {
      const m = d.params[k];
      if (typeof m === 'string' && cells.get(m)?.mix) reads.add(m);
    }
  /**
   * The cells of one number a sound's level is read from on its way out (decision 156): those up to the first place it is
   * summed in, then those from each place on; what comes after a mix read by its name is left out, up to the next place
   * (`fixed`). And the note each mix that follows it is played at (`keyed`).
   */
  const dialled = (g: Gathered, steps: readonly Step[], card?: readonly string[]) => {
    // (the note a mix is played at, whatever the voice's own place in it: how far it is from the voice's own pitch)
    for (const { mix, base = 0 } of steps) {
      if (!KEYS.some((k) => typeof decls.get(mix)?.params[k] === 'number')) continue;
      (g.keyed ??= {})[mix] ??= 2 ** ((base - g.b.offset) / 12);
    }
    const ways: string[][] = [[]];
    /** Is it in no mix read by its name since its last place: one that reads it there hears none of what comes after? */
    let open = true;
    const turned = (names: readonly string[] = []) => {
      if (open) ways[ways.length - 1]!.push(...names);
      else for (const n of names) (g.fixed ??= new Set()).add(n);
    };
    for (let i = steps.length - 1; i >= 0; i--) {
      const { mix } = steps[i]!;
      turned(steps[i]!.dials);
      const c = cells.get(mix);
      if (reads.has(mix)) open = false;
      if (c && isPlace(c)) {
        ways.push([]);
        open = true;
      }
    }
    turned(card);
    for (const w of ways) w.sort();
    // (it goes two ways, at levels of other cells: neither turns it alone)
    if (g.dials && g.dials.map((w) => w.join()).join('|') !== ways.map((w) => w.join()).join('|')) {
      g.fixed = new Set([...(g.fixed ?? []), ...g.dials.flat(), ...ways.flat()]);
      g.dials = [];
    } else if (!g.fixed?.size || !g.dials) g.dials ??= ways;
  };
  const termKey = (b: Binding) =>
    [
      b.voice.name,
      ...(b.ring ? [`*${b.ring.name}`] : []),
      b.offset,
      ...b.pitches.map((t) => `${t.sign}${t.ref.name}${JSON.stringify(t.ref.pick)}${t.ref.shift}`),
      ...(b.locks ? [JSON.stringify(b.locks)] : []),
    ].join('|');
  // (played through an instrument with sound parameters of its own, a module after its voices, it is another output
  // from the same product played without it: decision 067)
  const isStage = (n: string) => {
    const d = decls.get(n);
    return !!d && [...Object.keys(d.params), ...Object.keys(d.paramCells ?? {}), ...Object.keys(d.paramClocks ?? {})].some((k) => VOICE_PARAMS.has(k));
  };
  const stageKey = (through: Iterable<string>) => {
    const stages = [...through].filter(isStage);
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
      for (const { b, through: inside, steps, top, index } of bindings.flatMap((x, index) => expand(x).map((e) => ({ ...e, top: x, index })))) {
        const through = !inPlace && isStage(mix.name) ? [mix.name, ...inside] : inside;
        const key = termKey(b) + stageKey(through);
        let g = gathered.get(key);
        // (the built-in card is in no line: what is said about a sound it hears is said on the sound's own line)
        const span = sink.implicit ? top.voice.span : mix.span;
        if (!g) gathered.set(key, (g = { b, span, gains: [0, 0], via: new Set(), parts: [], through: new Set(), hops: new Map() }));
        // (a channel that is a mix cell is one it goes through too, at its gain there; one written on the card is the card's)
        const all = [{ mix: mix.name, index, gain: top.gain, bare: true, ...(top.dials ? { dials: top.dials } : {}) }, ...steps];
        if (inPlace) dialled(g, steps, top.dials);
        else dialled(g, all);
        const { gains: out, from, after } = inPlace ? reach(g, steps) : reach(g, all);
        for (const t of through) g.through.add(t);
        // mono: one channel feeds both sides
        const side = channels.length === 1 ? [1, 1] : ch === 0 ? [1, 0] : [0, 1];
        const part: [number, number] = [b.gain * side[0]!, b.gain * side[1]!];
        // (through a place: from there on, once each way it goes on, whatever plays into it)
        const k = inPlace ? top.gain : 1;
        const way = `${sink.name}|${ch}|${index}|${from}`;
        const last: [number, number] | null = !after ? null : g.ways?.has(way) ? [0, 0] : [out[0] * k * side[0]!, out[1] * k * side[1]!];
        (g.ways ??= new Set()).add(way);
        g.gains[0] += part[0];
        g.gains[1] += part[1];
        g.parts.push({ mix: mix.name, sink: sink.name, gains: part, ...(last ? { last } : {}), entry: { channel: ch, index, label: entryLabel(top) } });
        g.via.add(mix.name).add(sink.name);
      }
    });
  }
  // reads: a mix a resonator is excited by (excite=), a sound tape records (write=) or a compressor listens to
  // (compressorkey=): what no sound card plays still plays (into what it feeds), but isn't heard itself
  {
    for (const name of reads) {
      const mix = cells.get(name)!;
      for (const { b, through: inside, steps, top, index } of ownBindings(mix).flatMap((x, index) => expand(x).map((e) => ({ ...e, top: x, index })))) {
        const all = [{ mix: name, index, gain: top.gain, bare: true, ...(top.dials ? { dials: top.dials } : {}) }, ...steps];
        const through = isStage(name) ? [name, ...inside] : inside;
        const key = 'send:' + termKey(b) + stageKey(through);
        // (what a card plays too is the same sound, heard by both)
        const known = gathered.get(key) ?? [...gathered.values()].find((g) => termKey(g.b) + stageKey(g.through) === termKey(b) + stageKey(through));
        if (known) {
          dialled(known, all);
          reach(known, all);
          continue;
        }
        const g: Gathered = { b, span: mix.span, gains: [b.gain, b.gain], via: new Set([name]), parts: [], through: new Set(through), silent: true, hops: new Map() };
        dialled(g, all);
        reach(g, all);
        gathered.set(key, g);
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
        for (const { b, through, steps } of named.flatMap((x) => expand(x))) {
          const key = termKey(b) + stageKey(through);
          let g = gathered.get(key) ?? [...gathered.values()].find((x) => termKey(x.b) === key);
          if (!g) gathered.set(key, (g = { b, span: card.span, gains: [0, 0], via: new Set(), parts: [], through: new Set(), hops: new Map() }));
          // (on no sound card it is heard there, through its places)
          dialled(g, steps);
          if (!g.parts.length) reach(g, steps);
          for (const t of through) g.through.add(t);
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
    const r = b.ring && cells.get(b.ring.name);
    if (r && !r.voice && !r.root) cells.set(r.name, { ...r, voice: true });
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
  return { cells: cells as Cells, sinks, cards, bindings, soundHead };
}
export type Bound = ReturnType<typeof bindVoices>;

/** The cells a style= names: its ends' cells (or their mixes' terms), and its curve. */
export function styleRefs(s: StyleSpec): Ref[] {
  const of = (p: StylePoint): Ref[] => (p.kind === 'cell' ? [p.ref] : p.terms.map((t) => t.ref));
  return [...(s.set ? s.set.flatMap((m) => of(m.point)) : of(s.from)), ...(s.to ? of(s.to) : []), ...(s.curve ? [s.curve] : [])];
}
