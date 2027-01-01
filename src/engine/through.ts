/**
 * Processors on a voice, of its notes (decision 148, #1286) and then of its sound (decision 149, #1214): `&lead loop=C4 from synth through chords through arpeggiator`
 * plays what the piece plays on `&lead` through each processor in turn, on the voice as it is.
 *
 * A processor is a template over a stand-in (decision 143): its harmony (`&in`), its levels (`&inLevel`), its notes
 * (`&inNotes`) and its meter (`&bar`) are its signature's parameters, told apart by their defaults' own lines
 * (`parameters.ts`); a page with no signature is read as the contract names them (docs/language/processors.md). It is taken
 * as any template is: for each one the compile adds a `from` line after the text, `&lead_chords from chords(in=…, …)`,
 * whose arguments are what the voice was given, written as lines:
 *
 *  1. the notes the voice plays are read off the compiled piece over its cycle, in steps of the meter, so its swing, its
 *     sections and its loops are in them, whatever the mix, the gate or the instrument that plays them;
 *  2. they are written as the processor takes them: a stack at each change in the order struck, with the loudest level
 *     (decision 119's harmony), or each note with its own start, length and level;
 *  3. the processor's own voice is the piece's, and it plays in the next one's place, or, the last, where the voice did:
 *     its card, its level there, its envelope and its instruments.
 *
 * A processor of sound is one whose parameter's default plays a live input (`&in s=input(mic)`): it takes the sound of what
 * the voice plays, `&lead_echo from echo(in=&lead_dry)`, the next takes the sound of that one, and what comes out of the
 * last is heard where the voice was. Its notes are the voice's still, so nothing is read or written for one.
 *
 * Every other output is the piece's as it was. Pure.
 */
import type { Diagnostic, Span } from './ast';
import { parse } from './parser';
import { topTokens } from './parser/use';
import { throughLines } from './references';
import { splitComment } from './edit';
import { clocking } from './clocking';
import { pieceTime } from './duration';
import { stepsPerPulse } from './meter';
import { MAX_HELD } from './heldnotes';
import { parametersOf, playsInput, type ParameterKind } from './parameters';
import { codeShifts, type CompileOptions, type CompileResult, type Origin, type Output, type Stage, type Take } from './program';
import { eventsBetween, plan, voiceFor } from './realize';
import { readsAsValue, resolvedHash, signatureOf } from './use';
import { MAX_REPS } from './parser/scanner';

/** Notes are written in steps of a pulse over one of these, the coarsest that holds them all, else the last. */
const DIVISIONS = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 96];
/** How near a step a note is taken to be on it, in pulses: a millisecond at 120 bpm. */
const NEAR = 0.002;
/** A piece whose notes chance draws is read over at least this many bars, then comes round. */
export const CHANCE_BARS = 16;
/** The longest a voice's notes are read (s): past it they come round, and the compile says so. */
export const LONGEST_READ = 1800;

/** Does a text put a voice through a processor? (Cheap: one that doesn't compiles as it always has.) */
export const hasThrough = (text: string): boolean => /^\s*[&*].*\sthrough(?:\s|$)/m.test(text) && throughLines(text).length > 0;

/** A processor's page as a template: its text with a signature and a head that is a mix, and what each parameter stands for. */
interface Template {
  readonly text: string;
  /** Its cell that plays out, bare. */
  readonly head: string;
  readonly params: ReadonlyMap<ParameterKind, string>;
  /** The kind of its main parameter, given after the arguments; null where what the voice gives is all by keyword. */
  readonly main: ParameterKind | null;
  /** Is its head a line of notes (`&arp over=&in …`), with no voice or level of its own? The voice and its levels are put to it. */
  readonly line: boolean;
  /** The voices it plays its own notes on, bare: the piece's voice takes their place; and the key the first plays its 0 at (semitones from C4). */
  readonly voices: readonly string[];
  readonly root: number;
}

/** A line's own cell. */
const HEAD_OF = /^\s*&([A-Za-z_][A-Za-z0-9_]*)/;

/** The contract's stand-ins (processors.md), for a page that declares no signature. */
const STAND_INS = ['in', 'inLevel', 'inNotes', 'bar'];

const semis = (freq: number, a4: number) => 12 * Math.log2(freq / a4) + 9;

/** A processor's page read as a template, or why it is none. */
function templateOf(id: string, page: string, compile: (text: string) => CompileResult, a4: number): Template | { readonly problem: string } {
  const lines = page.split('\n');
  const codeOf = (l: string) => splitComment(l)[0];
  const nameOf = (l: string) => /^\s*&([A-Za-z_][A-Za-z0-9_]*)(?=\s|$)/.exec(codeOf(l))?.[1];
  const signature = signatureOf(page);
  if (signature?.main) return overMain(id, page, signature, compile, a4);
  const isCard = (l: string) => /\smap=(?:sample|midi(?:\([^)]*\))?)(?=\s|$)/.test(codeOf(l));
  const heads = signature ? signature.names.map((n) => n.slice(1)) : lines.filter(isCard).map((l) => nameOf(l)!);
  // (a card that names no map=, `&out over=&key snap=… [&inNotes]`: the page's &out, as the contract has it)
  const head = heads.length ? heads[0]! : lines.some((l) => nameOf(l) === 'out') ? 'out' : undefined;
  if (head === undefined || heads.length > 1)
    return { problem: `"${id}" is no processor: it plays out through ${heads.length > 1 ? 'more than one cell' : 'nothing'} (docs/language/processors.md)` };
  const body = lines.map((l) => {
    if (nameOf(l) !== head || readFromLine(l)) return l;
    const bare = codeOf(l)
      .replace(/\smap=(?:sample|midi(?:\([^)]*\))?)(?=\s|$)/, '')
      .trimEnd();
    // (a card plays one cell as it is, `&keys map=midi &locked`: as a mix, the cell in brackets)
    return bare.replace(/\s(&[A-Za-z_][A-Za-z0-9_]*)$/, (whole, ref: string) => (topTokens(bare).length === 2 ? ` [${ref}]` : whole));
  });
  const defined = new Set(lines.flatMap((l) => nameOf(l) ?? []));
  // (a processor of sound's stand-in is what plays the first live input, by its line, whatever its name)
  const input = signature ? undefined : parse(page).cells.find(playsInput)?.name;
  const text = signature
    ? body.join('\n')
    : [
        `&${head} from (${(input === undefined ? STAND_INS : [input, 'bar'])
          .filter((n) => defined.has(n))
          .map((n) => `&${n}`)
          .join(', ')})`,
        ...body,
      ].join('\n');
  const params = new Map<ParameterKind, string>();
  for (const p of parametersOf(text)) if (!params.has(p.kind)) params.set(p.kind, p.name);
  if (params.has('sound')) return { text, head, params, main: null, line: false, voices: [], root: 0 };
  if (!params.has('harmony') && !params.has('notes'))
    return { problem: `"${id}" is no processor: no parameter of it stands for a harmony (&in), for notes (&inNotes) or for a sound (&in s=input(mic))` };
  // (its own voices: those its page plays, but over a score's notes, which bring theirs)
  if (!params.has('harmony')) return { text, head, params, main: null, line: false, voices: [], root: 0 };
  const alone = compile(page);
  const voices = [...new Set(alone.outputs.filter((o) => !o.kit).map((o) => o.voice))];
  if (!voices.length || voices.some((v) => !defined.has(v))) return { problem: `"${id}" plays on no voice of its own for the piece's to take the place of` };
  return {
    text,
    head,
    params,
    main: null,
    line: false,
    voices,
    root: rootOf(alone, voices[0]!, a4),
  };
}

/** The key a voice plays its 0 at, in whole semitones from C4. */
const rootOf = (r: CompileResult, voice: string, a4: number): number =>
  Math.round(
    semis(
      voiceFor(
        r,
        r.outputs.find((o) => o.voice === voice)!,
        0,
      )!.freq,
      a4,
    ),
  );

/**
 * A template with a main parameter (`&arp from (&clock) &in`) as a processor: what comes through is its main argument. What
 * that stands for is read from how the template reads it, since it has no default to say so: as a value, a table, a clock
 * or an operation's cell (`over=&in`, `step=&in`, `invert(&in, 1)`), it is a harmony; as a term of a mix it is what sounds,
 * and the template is one of notes where it moves their pitch (`over=&key snap [&in]`, `[&in * &shift]`), else one of sound.
 * It is taken once over a chord, or over a note on a voice, to see which.
 */
function overMain(
  id: string,
  page: string,
  signature: NonNullable<ReturnType<typeof signatureOf>>,
  compile: (text: string) => CompileResult,
  a4: number,
): Template | { readonly problem: string } {
  const [name] = signature.names;
  if (signature.names.length !== 1 || !name) return { problem: `"${id}" is no processor: it plays out through more than one cell (docs/language/processors.md)` };
  const main = signature.main!.slice(1);
  // (the cells it is taken over, none of whose names a copy's can be: `&probe_…`)
  const taken = (given: string) =>
    compile(['&meter meter("4/4") step=120bpm', given, '&sine s=sine loop=C4', `&probe from "${id}" &given`, '&card map=sample [&probe]'].join('\n'));
  const base = { text: page, head: name.slice(1), voices: [], root: 0 };
  const chord = taken('&given step=1m [0,4,7]');
  const lines = (chord.expanded ?? '').split('\n').map((l) => splitComment(l)[0]);
  // (`write=&in`, `excite=&in`, `compressorkey=&in` hear a sound, as a mix's term does)
  if (lines.some((l) => HEAD_OF.exec(l)?.[1] !== 'given' && readsAsValue(l.replace(/\s(?:write|excite|compressorkey)=\S+/g, ''), 'given'))) {
    const params = new Map<ParameterKind, string>([['harmony', main]]);
    // (its own voices, `&voice loop=C4`: the piece's takes their place; a head that is a line has none)
    const voices = [...new Set(chord.outputs.map((o) => o.voice))];
    if (!voices.length && chord.cells.get('probe')?.map?.kind === 'amp') return { problem: `"${id}" is no processor: it gives levels, not notes` };
    if (!voices.length) return { ...base, params, main: 'harmony', line: true };
    if (voices.some((v) => !v.startsWith('probe_'))) return { problem: `"${id}" plays on no voice of its own for the piece's to take the place of` };
    return { ...base, params, main: 'harmony', line: false, voices: voices.map((v) => v.slice('probe_'.length)), root: rootOf(chord, voices[0]!, a4) };
  }
  const note = taken('&given [&(step=1m 0) * &sine]');
  const heard = note.outputs.filter((o) => o.voice === 'sine');
  if (!heard.length) return { problem: `"${id}" is no processor: what goes into its &${main} doesn't come out of it (docs/language/processors.md)` };
  const kind: ParameterKind = heard.some((o) => o.mods.length || o.locks?.length) ? 'notes' : 'sound';
  return { ...base, params: new Map([[kind, main]]), main: kind, line: false };
}

/** Is it a signature or a `from` line, not a cell's own? */
const readFromLine = (l: string): boolean => topTokens(splitComment(l)[0]).some((t) => t.text === 'from');

/** A note read off a voice, in steps of a pulse over `per`. */
interface Step {
  readonly from: number;
  readonly to: number;
  /** Semitones from C4. */
  readonly key: number;
  readonly level: number;
}

/** Is a term read while a note sounds (an envelope, a sweep), rather than at the steps of a line? */
function sweeps(result: CompileResult, cell: string): boolean {
  const c = result.cells.get(cell);
  return !!c && (c.loops || c.map?.kind === 'lin' || c.map?.kind === 'adsr');
}

/** What an output plays, wherever it is heard: the line that starts its notes, and what moves them. */
const lineOf = (o: Output): string => JSON.stringify([o.voice, o.ring, o.cell, o.pick, o.shift, o.sign, o.offset, o.mods, o.levels, o.locks]);

const brief = (n: number, digits: number) => String(+n.toFixed(digits));

/**
 * The notes some outputs of a piece play, over its cycle, in steps of a pulse: `root` the frequency the voice plays its 0
 * at and `gain` the level of the first, each output's own beside it; `before` how long what it plays over lasts. One voice of an instrument of several is read, the first.
 */
function notesOf(
  result: CompileResult,
  outputs: readonly Output[],
  meter: string,
  a4: number,
  before: number | null,
): { notes: Step[]; per: number; length: number; ends: boolean; cut: boolean; seconds: number } {
  // (each line once, however many places it is heard in)
  const seen = new Set<string>();
  const heard = outputs.filter((o) => {
    if (o.voice !== outputs[0]!.voice) return false;
    const line = lineOf(o);
    return !seen.has(line) && !!seen.add(line);
  });
  // (what acts on the voice acts on it still, where the processor's notes play: its own bend, its slide, its strike, a
  // tape's wow, a sweep; only what a line steps is in the notes)
  const own = result.cells.get(outputs[0]!.voice)?.pitch;
  const plays = (t: { readonly cell: string }) => t.cell !== own && !sweeps(result, t.cell);
  const mine: CompileResult = {
    ...result,
    cells: new Map(
      [...result.cells].map(
        ([n, c]) =>
          [n, 'varispeed' in c.params || c.glide || c.oneshot ? { ...c, glide: undefined, oneshot: undefined, params: { ...c.params, varispeed: undefined } } : c] as const,
      ),
    ) as CompileResult['cells'],
    outputs: heard.map((o) => ({ ...o, tape: undefined, levels: o.levels.filter(plays), mods: o.mods.filter(plays) })),
  };
  const statics = codeShifts(mine);
  const clock = clocking(mine, statics).played(meter);
  const { perStep, bar: pulses } = pulsesOf(result, meter);
  const at = (seconds: number) => clock.stepAt(seconds) * perStep;
  const time = pieceTime(mine);
  const bar = clock.q(pulses / perStep);
  const round = time.cycle !== null && Number.isFinite(time.cycle) ? time.cycle : (time.longest ?? bar);
  const events = plan(mine, statics, result.off);
  const playedIn = (from: number, to: number) => eventsBetween(events, from, to, true).filter((e) => e.at >= from - 1e-6 && e.at < to - 1e-6);
  // (does it play the same again after so long? a line on a belt or a motor never does)
  const near = (a: number, b: number) => Math.abs(a - b) < 0.005;
  const repeats = (after: number) => {
    const [first, next] = [playedIn(0, after), playedIn(after, 2 * after)];
    return (
      first.length === next.length &&
      first.every((e, i) => near(next[i]!.at - after, e.at) && near(next[i]!.freq / e.freq, 1) && near(next[i]!.levels[0]?.level ?? 1, e.levels[0]?.level ?? 1))
    );
  };
  let whole = time.ends ?? round;
  if (time.ends === null) {
    if (before !== null && !time.chance && repeats(before)) whole = before;
    else {
      // (whole bars: a line of seven steps over a bar of eight comes round on its first after seven, and what follows it stays in step)
      const barsIn = (x: number) => at(x) / pulses;
      while (whole <= LONGEST_READ && Math.abs(barsIn(whole) - Math.round(barsIn(whole))) > 1e-3) whole += round;
      // (what chance draws, or what never comes round as it was, over more of it)
      const rounds = Math.ceil((CHANCE_BARS * bar) / whole - 1e-6);
      if (rounds > 1 && (time.chance || !repeats(whole))) whole *= rounds;
    }
  }
  const cut = !(whole <= LONGEST_READ);
  const seconds = cut ? Math.max(1, Math.floor(LONGEST_READ / bar)) * bar : whole;
  const loud = Math.max(...heard.map(levelOf));
  const gains = new Map(heard.map((o) => [o.id, loud > 0 ? levelOf(o) / loud : 1]));
  const root = semis(voiceFor(result, heard[0]!, 0)?.freq ?? a4, a4);
  const c4 = Math.round(root);
  const raw = playedIn(0, seconds).map((e) => ({
    from: at(e.at),
    to: at(Math.min(seconds, e.at + e.dur)),
    key: +(semis(e.freq, a4) - root).toFixed(2) + c4,
    level: (e.levels[0]?.level ?? 1) * (gains.get(e.output!) ?? 1),
  }));
  const end = at(seconds);
  const on = (x: number, per: number) => Math.abs(x * per - Math.round(x * per)) <= NEAR * per;
  const per = DIVISIONS.find((d) => on(end, d) && raw.every((n) => on(n.from, d) && on(n.to, d))) ?? DIVISIONS.at(-1)!;
  const step = (x: number) => Math.round(x * per);
  const length = Math.max(1, step(end));
  const notes = raw
    .map((n) => ({ from: step(n.from), to: Math.min(length, Math.max(step(n.from) + 1, step(n.to))), key: n.key, level: n.level }))
    .filter((n) => n.from < length)
    .sort((a, b) => a.from - b.from || a.key - b.key);
  return { notes, per, length, ends: time.ends !== null, cut, seconds };
}

/** A meter's pulse: its note value as a tap writes it (`8n` in 7/8, where a quarter would start again at each bar line), how many are in one of its steps, and in its bar. */
function pulsesOf(result: CompileResult, meter: string): { readonly value: string; readonly perStep: number; readonly bar: number } {
  const m = result.cells.get(meter)?.meter;
  return m ? { value: `${m.unit}n`, perStep: 1 / stepsPerPulse(m), bar: m.pulses } : { value: '4n', perStep: 1, bar: 4 };
}

/** Values over steps as a braid: each held for its length, a rest between. */
function braid(values: readonly { readonly from: number; readonly to: number; readonly text: string }[], length: number): string {
  const out: string[] = [];
  const hold = (text: string, n: number) => {
    // (a hold longer than a step may be written: the rest of it tied on, a rest in pieces)
    for (let k = 0; k < n; k += MAX_REPS) {
      const m = Math.min(MAX_REPS, n - k);
      const word = k && text !== '~' ? '_' : text;
      out.push(m === 1 ? word : `${word}@${m}`);
    }
  };
  let now = 0;
  for (const v of values) {
    if (v.from > now) hold('~', v.from - now);
    hold(v.text, v.to - v.from);
    now = v.to;
  }
  if (length > now) hold('~', length - now);
  return out.join(' ');
}

/** Values over steps as one step each, however long: how long each is, and what it says, the rests between them steps too. */
function changesOf(values: readonly { readonly from: number; readonly to: number; readonly text: string }[], length: number) {
  const sizes: number[] = [];
  const texts: string[] = [];
  const put = (size: number, text: string) => {
    if (size <= 0) return;
    sizes.push(size);
    texts.push(text);
  };
  let now = 0;
  for (const v of values) {
    put(v.from - now, '~');
    put(v.to - v.from, v.text);
    now = v.to;
  }
  put(length - now, '~');
  return { sizes, texts };
}

/** Notes as a harmony: a stack at each change in the order struck, and its loudest level (decision 119). */
function harmonyOf(notes: readonly Step[], length: number) {
  const starts = new Set(notes.map((n) => n.from));
  const changes = [...new Set(notes.flatMap((n) => [n.from, n.to]))].sort((a, b) => a - b);
  const stacks: { from: number; to: number; text: string }[] = [];
  const levels: { from: number; to: number; text: string }[] = [];
  let first = 0;
  const open: Step[] = [];
  for (const [i, c] of changes.entries()) {
    while (first < notes.length && notes[first]!.from <= c) open.push(notes[first++]!);
    for (let k = open.length - 1; k >= 0; k--) if (open[k]!.to <= c) open.splice(k, 1);
    const to = changes[i + 1] ?? length;
    if (!open.length || to <= c) continue;
    // (a key struck twice is one tone; past MAX_HELD, the lowest, as the keys held are)
    const keys = [...new Set(open.map((n) => n.key))];
    const low = new Set([...keys].sort((a, b) => a - b).slice(0, MAX_HELD));
    const text = `[${keys.filter((k) => low.has(k)).join(',')}]`;
    const last = stacks.at(-1);
    if (last && last.to === c && last.text === text && !starts.has(c)) {
      last.to = to;
      levels.at(-1)!.to = to;
      continue;
    }
    stacks.push({ from: c, to, text });
    levels.push({ from: c, to, text: brief(Math.max(...open.map((n) => n.level)), 3) });
  }
  return { stacks, levels };
}

/** Notes in as few lines as sound one at a time. */
function lanesOf(notes: readonly Step[]): Step[][] {
  const lanes: Step[][] = [];
  for (const n of notes) {
    const free = lanes.find((l) => l.at(-1)!.to <= n.from);
    if (free) free.push(n);
    else lanes.push([n]);
  }
  return lanes;
}

/** Every cell a cell's line reads, and what those read in turn. */
function readUnder(text: string, name: string): ReadonlySet<string> {
  const reads = new Map<string, string[]>();
  for (const raw of text.split('\n')) {
    const names = [...splitComment(raw)[0].matchAll(/&([A-Za-z_][A-Za-z0-9_]*)/g)].map((m) => m[1]!);
    if (names.length) reads.set(names[0]!, names.slice(1));
  }
  const out = new Set<string>();
  for (const queue = [name]; queue.length;)
    for (const n of reads.get(queue.pop()!) ?? [])
      if (!out.has(n)) {
        out.add(n);
        queue.push(n);
      }
  return out;
}

/** An argument set by the line on a cell the compile binds itself. */
const BOUND = 'is what the voice gives it: it has no value on a through';

/**
 * A text with voices put through processors, compiled: `base` compiles a text with lines after it (its `from` lines read by
 * `resolve`, the text's own numbers kept), and gives the piece with none of them put through.
 */
export function compileThrough(
  text: string,
  options: CompileOptions,
  a4: number,
  compile: (lines: readonly string[], options: CompileOptions) => CompileResult,
  alone: (page: string, options: CompileOptions) => CompileResult,
): CompileResult {
  const clauses = throughLines(text);
  const own = text.split('\n').length;
  const plain = compile([], options);
  if (!plain.ok || !clauses.length) return plain;
  const said: Diagnostic[] = [];
  const added: string[] = [];
  // (which processor each added line takes, by its private id; and which voice's line each added line is of)
  const pages = new Map<string, string>();
  const spans: Span[] = [];
  // (the cards written for the compile alone: no output of the piece's is heard on one)
  const cards = new Set<string>();
  const takes = new Map<string, { id: string; hash: string; index: number; head: string; span: Span }>();
  const add = (line: string, span: Span) => {
    added.push(line);
    spans.push(span);
  };
  const withPages: CompileOptions = { ...options, resolve: (id, hash) => pages.get(id) ?? options.resolve?.(id, hash) ?? null };
  const names = new Set(plain.cells.keys());
  const fresh = (name: string) => {
    let n = name;
    for (let k = 2; names.has(n); k++) n = `${name}${k}`;
    names.add(n);
    return n;
  };
  /** Each voice's place in the piece: its outputs as the piece plays it, and the last processor's cells and reference. */
  const moved: Moved[] = [];
  let now = plain;
  for (const { voices, through, span } of clauses) {
    const say = (message: string, severity: Diagnostic['severity'] = 'error') => said.push({ severity, message, span });
    const [voice] = voices;
    if (voice === undefined || voices.length > 1) {
      say('A line that takes several cells has no one voice to put through a processor: give the voice its own line');
      continue;
    }
    const before = plain.outputs.filter((o) => o.voice === voice || o.through.includes(voice));
    // (switched off, or written and not played: nothing to put through)
    if (plain.cells.get(voice)?.off) continue;
    // each processor's page read first: what a voice must be depends on whether any takes its notes
    const stagesOf: { readonly p: (typeof through)[number]; readonly page: { readonly hash: string }; readonly template: Template }[] = [];
    let problem: string | null = null;
    for (const p of through) {
      const page = resolvedHash(p.id, options);
      const template = page && templateOf(p.id, page.text, (t) => alone(t, options), a4);
      if (!page || !template) problem = options.resolve ? `No fragment "${p.id}" to go through` : `No library to take "${p.id}" from: compileSource(text, env, { resolve })`;
      else if ('problem' in template) problem = template.problem;
      else if (!template.params.has('sound') && stagesOf.at(-1)?.template.params.has('sound'))
        problem = `"${p.id}" is a processor of notes, and "${stagesOf.at(-1)!.p.id}" before it gives sound: put it before the processors of sound`;
      else {
        if (page.changed) say(`"${p.id}" has changed since this piece was saved: its current version plays`, 'warning');
        stagesOf.push({ p, page, template });
        continue;
      }
      break;
    }
    if (problem !== null) {
      say(problem);
      continue;
    }
    const ofNotes = stagesOf.some((x) => !x.template.params.has('sound'));
    if (!before.length || before.some((o) => o.kit || (o.drone && ofNotes))) {
      const kit = plain.outputs.some((o) => o.kit && [...(plain.cells.get(o.voice)?.units ?? [])].some((u) => u.atom.kind === 'ref' && u.atom.name === voice));
      say(
        kit || before.some((o) => o.kit)
          ? `&${voice} is played as a kit's drum, and drums go past a processor on their line: put the kit's mix through it (&loud from echo(in=&drums))`
          : `&${voice} plays no notes to put through a processor: a line plays on it (&theme * &${voice})`,
      );
      continue;
    }
    const under = readUnder(plain.expanded ?? text, voice);
    // (a voice of its own line may read the tune's time, `loop=cycle(&tune)`, and has no notes of its own for that)
    const written = before.find((o) => o.voice !== voice && under.has(o.cell));
    if (written) {
      say(
        `&${voice} is a mix with notes of its own (&${written.cell}), not the voice they play on: put &${written.voice} through the processor, or its sound through one of sound (&loud from echo(in=&${voice}))`,
      );
      continue;
    }
    if (ofNotes && before.some((o) => plain.cells.get(o.cell)?.fill)) {
      say(`&${voice} plays what a plugin writes a lap at a time, with no lap of its own for a processor to read`);
      continue;
    }
    if (parted(before, ofNotes ? placeOf : heardAt)) {
      say(`&${voice} plays one line in one place and another in another (its instruments or its cards), and what a processor makes of them has one: give each its own voice`);
      continue;
    }
    const meter = plain.mainMeter;
    if (!meter && ofNotes) {
      say(`A processor plays on the piece's meter, and this piece has none: &bar meter("4/4") step=120bpm`);
      continue;
    }
    let playing = before;
    const passes: Moved['passes'][number][] = [];
    let lasted: number | null = null;
    let failed = false;
    let sound: { dry: string; head: string } | null = null;
    /** A processor taken with what the voice gives it: its line, and the cell it plays out through. */
    const take = (k: number, p: (typeof through)[number], hash: string, template: Template, given: ReadonlyMap<string, string>): string => {
      const head = fresh(`${voice}_${p.id.replace(/[^A-Za-z0-9_]+/g, '_')}`);
      const id = `through:${takes.size}`;
      pages.set(id, template.text);
      takes.set(id, { id: p.id, hash, index: k, head: template.head, span });
      const main = template.main && template.params.get(template.main);
      const named = [...[...given].filter(([n]) => n !== main).map(([n, v]) => `${n}=&${v}`), ...(p.args ?? []).map((a) => `${a.name}=${a.value}`)];
      add(`&${head} from "${id}"${named.length ? `(${named.join(', ')})` : ''}${main ? ` &${given.get(main)}` : ''}`, span);
      return head;
    };
    // (heard, for its outputs to be there to move: on a card of its own, or the built-in one where the piece writes none)
    const hear = (cell: string) => {
      if (plain.builtinCard) return;
      const card = fresh(`${cell}_card`);
      cards.add(card);
      add(`&${card} map=sample [&${cell}]`, span);
    };
    for (const [k, { p, page, template }] of stagesOf.entries()) {
      const bound = (p.args ?? []).find(
        (a) => template.voices.includes(a.name.split('.')[0]!) || [...template.params].some(([kind, n]) => kind !== 'value' && n === a.name.split('.')[0]),
      );
      if (bound) {
        say(`"${p.id}"'s ${bound.name}= ${BOUND}`);
        failed = true;
        break;
      }
      const source = template.params.get('sound');
      if (source !== undefined) {
        if (sound === null) {
          const [one, dry] = [fresh(`${voice}_dryOne`), fresh(`${voice}_dry`)];
          add(`&${one} step=${meter ? `&${meter}:1m` : 1} 0`, span);
          add(`&${dry} [&${one} * &${voice}]`, span);
          sound = { dry, head: dry };
        }
        const bar = template.params.get('meter');
        sound.head = take(k, p, page.hash, template, new Map([[source, sound.head], ...(bar && meter ? [[bar, meter] as const] : [])]));
        continue;
      }
      if (!meter) break;
      const read = notesOf(now, playing, meter, a4, lasted);
      lasted = read.seconds;
      if (read.cut) say(`&${voice}'s notes are read for ${LONGEST_READ / 60} minutes, then come round: they are back together later than that, or never`, 'warning');
      const { value } = pulsesOf(plain, meter);
      const once = read.ends ? ' laps=1' : '';
      const step = `legato=1 step=&${meter}:${value}${read.per === 1 ? '' : `*${read.per}`}${once}`;
      const args = new Map<string, string>();
      let levels: string | null = null;
      const harmony = template.params.get('harmony');
      const level = template.params.get('level');
      const notes = template.params.get('notes');
      const bar = template.params.get('meter');
      let line = '';
      if (harmony) {
        // (each change one step of a time of its own, however long it lasts: a line stepped by `&in` strikes at each step of
        // it, so a chord held is struck once)
        const { stacks, levels: loud } = harmonyOf(read.notes, read.length);
        const { sizes, texts } = changesOf(stacks, read.length);
        const time = fresh(`${voice}_inTime`);
        add(`&${time} scan(${sizes.join(' ')}) step=&${meter}:${value}*${sizes.length * read.per}/${read.length}`, span);
        const change = `legato=1 step=&${time}:pulse${once}`;
        line = fresh(`${voice}_in`);
        add(`&${line} ${change} ${texts.join(' ')}`, span);
        args.set(harmony, line);
        if (level || template.main) {
          levels = fresh(`${voice}_inLevel`);
          add(`&${levels} map=amp ${change} ${changesOf(loud, read.length).texts.join(' ')}`, span);
          if (level) args.set(level, levels);
        }
      }
      if (notes) {
        const mix = fresh(`${voice}_inNotes`);
        const terms = (read.notes.length ? lanesOf(read.notes) : [[]]).map((lane) => {
          const [n, l] = [fresh(`${voice}_note`), fresh(`${voice}_noteLevel`)];
          line ||= n;
          add(
            `&${n} ${step} ${braid(
              lane.map((x) => ({ from: x.from, to: x.to, text: brief(x.key, 2) })),
              read.length,
            )}`,
            span,
          );
          add(
            `&${l} map=amp ${step} ${braid(
              lane.map((x) => ({ from: x.from, to: x.to, text: brief(x.level, 3) })),
              read.length,
            )}`,
            span,
          );
          return `&${n} * &${l} * &${voice}`;
        });
        add(`&${mix} [${terms.join(', ')}]`, span);
        args.set(notes, mix);
      }
      if (bar) args.set(bar, meter);
      for (const v of template.voices) args.set(v, voice);
      let head = take(k, p, page.hash, template, args);
      // (a template over a harmony says nothing of its levels, and a line nothing of a voice: both are put to what it plays)
      if (template.main && levels) {
        const played = fresh(`${head}_played`);
        add(`&${played} [&${head} * &${levels}${template.line ? ` * &${voice}` : ''}]`, span);
        head = played;
      }
      hear(head);
      passes.push({ cell: head, index: k, id: p.id, root: template.root, ends: read.ends ? line : null });
      if (k === through.length - 1) break;
      now = compile(added, withPages);
      if (!now.ok) break;
      const after = retuned(now, voice, template.root);
      playing = after.outputs.filter((o) => (o.voice === voice || o.through.includes(voice)) && o.through.includes(head));
      now = after;
      if (!playing.length) break;
    }
    if (failed) continue;
    // (the voice at its own level, one note a bar: what each of its voices adds to a level is read against it)
    const [ref, one] = [fresh(`${voice}_reference`), fresh(`${voice}_one`)];
    add(`&${one} step=${meter ? `&${meter}:1m` : 1} 0`, span);
    add(`&${ref} [&${one} * &${voice}]`, span);
    hear(ref);
    if (sound !== null) hear(sound.head);
    moved.push({ voice, before, passes, sound, reference: ref });
    now = plain;
  }
  const all = added.length ? compile(added, withPages) : plain;
  const placed = (d: Diagnostic): Diagnostic => (d.span.line > own && d.span.line <= own + spans.length ? { ...d, span: spans[d.span.line - own - 1]! } : d);
  const diagnostics = [...all.diagnostics.map(placed), ...said].sort((a, b) => a.span.line - b.span.line || a.span.col - b.span.col);
  const written = (line: number) => (line > own ? (spans[line - own - 1]?.line ?? line) : line);
  const from = (x: Origin): Origin => (x.id === null ? { ...x, line: written(x.line) } : { ...x, id: takes.get(x.id)?.id ?? x.id });
  // (a line added here is the voice's line's, so that a reader of the piece, an outline, counts none of them as written)
  const lent = [...all.cells.values()].flatMap((c): [string, Origin[]][] =>
    c.span.line > own && c.span.line <= own + spans.length && !cards.has(c.name) ? [[c.name, [{ id: null, line: written(c.span.line) }]]] : [],
  );
  return {
    ...all,
    ...(moved.length ? routed(all, moved, a4) : {}),
    ...(cards.size ? { cells: new Map([...all.cells].filter(([n]) => !cards.has(n))) as CompileResult['cells'] } : {}),
    ok: !diagnostics.some((d) => d.severity === 'error'),
    diagnostics,
    ...(all.takes
      ? {
          takes: all.takes.map((t): Take => {
            const mine = takes.get(t.id);
            return mine ? { ...t, id: mine.id, hash: mine.hash, span: mine.span, through: { index: mine.index, head: mine.head } } : t;
          }),
        }
      : {}),
    ...(all.origins || added.length ? { origins: new Map([...lent, ...[...(all.origins ?? [])].map(([n, o]) => [n, o.map(from)] as [string, Origin[]])]) } : {}),
  };
}

/** A voice's outputs moved so that its 0 sounds at `root` (semitones from C4), where the processor's own voice does. */
function retuned(result: CompileResult, voice: string, root: number, a4 = 440): CompileResult {
  return {
    ...result,
    outputs: result.outputs.map((o) => {
      if (o.voice !== voice && !o.through.includes(voice)) return o;
      return { ...o, offset: o.offset + root - Math.round(semis(voiceFor(result, o, 0)?.freq ?? a4, a4)) };
    }),
  };
}

/** How loud an output is where it is loudest: on its cards, or, sent as MIDI alone, at its entry's gain. */
const levelOf = (o: Output): number => loudest(o.gains) || Math.max(0, ...(o.midi ?? []).map((m) => m.gain));
const loudest = (g: readonly [number, number]) => Math.max(...g.map(Math.abs));

/** A voice put through processors: its outputs as the piece plays it, and the cells that stand for it after each kind. */
interface Moved {
  readonly voice: string;
  readonly before: readonly Output[];
  /** What goes into the processors of sound, and the last of them, heard where the voice was; null: the voice itself. */
  readonly sound: { readonly dry: string; readonly head: string } | null;
  /** The voice alone at its own level. */
  readonly reference: string;
  /** Each processor of notes by its cell: its place on the voice's line, its id, the key it plays its 0 at, and the line whose laps end it. */
  readonly passes: readonly { readonly cell: string; readonly index: number; readonly id: string; readonly root: number; readonly ends: string | null }[];
}

type Pair = readonly [number, number];
const by = (a: Pair, b: Pair): [number, number] => [a[0] * b[0], a[1] * b[1]];
/** `a` over `b`, a channel; where `b` is silent, over its other one. */
const over = (a: Pair, b: Pair): [number, number] => [a[0] / (b[0] || b[1] || 1), a[1] / (b[1] || b[0] || 1)];

/** The way a sound goes: its gains to the cards, and the mixes it is read in and the places it comes through (decision 149). */
type Way = Pick<Output, 'gains' | 'parts' | 'through' | 'via' | 'mixes' | 'places'>;

/** A way entered at so many times the level. */
const entered = <T extends Omit<Way, 'via'>>(x: T, k: Pair): T => ({
  ...x,
  gains: by(x.gains, k),
  parts: x.parts.map((p) => ({ ...p, gains: by(p.gains, k), ...(p.last && !x.places?.length ? { last: by(p.last, k) } : {}) })),
  ...(x.places ? { places: x.places.map((p, i) => (i ? p : { ...p, gains: by(p.gains, k) })) } : {}),
  ...(x.mixes ? { mixes: x.mixes.map((m) => (m.after ? m : { ...m, gains: by(m.gains, k) })) } : {}),
});

/** One way after another: what leaves the first (its cards' gains) enters the second. What reads the first's mixes reads them before the second: `readOf`. */
function along<T extends Omit<Way, 'via'>>(first: T, then: Omit<Way, 'via'>): T {
  const behind = first.places?.length ?? 0;
  // (what leaves the last place of the first way, or the sound itself where it comes through none)
  const next = entered(then, behind ? (first.parts[0]?.last ?? [0, 0]) : first.gains);
  const places = [...(first.places ?? []), ...(next.places ?? [])];
  const mixes = [...(first.mixes ?? []).filter((m) => !m.read), ...(next.mixes ?? []).map((m) => ({ ...m, ...(behind ? { after: (m.after ?? 0) + behind } : {}) }))];
  return {
    ...first,
    gains: by(first.gains, then.gains),
    parts: then.parts.map((p, i) => ({ ...p, gains: by(p.gains, first.gains), ...(places.length ? { last: then.places?.length ? p.last! : next.parts[i]!.gains } : {}) })),
    through: [...then.through, ...first.through],
    places: places.length ? places : undefined,
    mixes: mixes.length ? mixes : undefined,
  };
}

/** A way as the readers of its mixes hear it (a tape, a resonator, a compressor's key), on no card: none where nothing reads it. */
function readOf<T extends Omit<Way, 'via'>>(x: T): T[] {
  const mixes = (x.mixes ?? []).filter((m) => m.read);
  return mixes.length ? [{ ...x, parts: [], mixes }] : [];
}

/** The piece's outputs and rings with each voice moved: what its last processor plays, in every place the voice was played. */
function routed(all: CompileResult, moved: readonly Moved[], a4: number): Pick<CompileResult, 'outputs' | 'rings' | 'stages'> {
  const of = (voice: string) => (o: Output) => o.voice === voice || o.through.includes(voice);
  const out = all.outputs.filter((o) => !moved.some((m) => of(m.voice)(o) || (m.sound !== null && o.through.includes(m.sound.head))));
  const rings = all.rings.filter((x) => !moved.some((m) => m.sound !== null && x.through.includes(m.sound.head)));
  const stages: Stage[] = [];
  for (const { voice, before, passes, sound, reference } of moved) {
    const its = all.outputs.filter(of(voice));
    const unit = (v: string) => its.find((o) => o.voice === v && o.through.includes(reference))?.gains ?? ([1, 1] as const);
    // (the first voice's 0, where the piece plays it: an instrument's others keep their distance from it)
    const zero = Math.round(semis(voiceFor(all, before[0]!, 0)?.freq ?? a4, a4));
    // (what each processor of notes gives out, #1291: at its own key, the voice's level taken off)
    for (const { cell, index, id, root, ends } of passes)
      stages.push({
        voice,
        index,
        id,
        cell,
        a4,
        outputs: its
          .filter((o) => o.through.includes(cell))
          .map((o) => ({ ...entered(o, over([1, 1], unit(o.voice))), offset: o.offset + root - zero, ...(ends ? { endsWith: ends } : {}) })),
      });
    const last = passes.at(-1);
    const played =
      last === undefined
        ? before
        : its
            .filter((o) => o.through.includes(last.cell))
            .flatMap((p) => {
              const k = loudest(p.gains) / Math.max(1e-9, loudest(unit(p.voice)));
              return placesOf(
                before.filter((o) => o.voice === p.voice),
                placeOf,
              ).map((b, i): Output => {
                const way = entered(b, [k, k]);
                return {
                  ...p,
                  id: `${p.id}:${last.cell}${i ? `:${i}` : ''}`,
                  offset: p.offset + last.root - zero,
                  gains: way.gains,
                  parts: way.parts,
                  places: way.places,
                  mixes: way.mixes,
                  levels: [...p.levels, ...b.levels.filter((t) => sweeps(all, t.cell))],
                  mods: p.locks ? p.mods : [...p.mods, ...b.mods.filter((t) => sweeps(all, t.cell) && t.cell !== all.cells.get(p.voice)?.pitch)],
                  select: [],
                  through: b.through,
                  via: b.via,
                  envelope: b.envelope,
                  envelopeCell: b.envelopeCell,
                  span: b.span,
                  ...(b.midi ? { midi: b.midi.map((x) => ({ ...x, gain: x.gain * k })) } : {}),
                  ...(b.silent ? { silent: true } : {}),
                  ...(b.tape ? { tape: b.tape } : {}),
                  ...(last.ends ? { endsWith: last.ends } : {}),
                };
              });
            });
    if (sound === null) {
      out.push(...played);
      continue;
    }
    // what the voice plays, where it is heard the first time, goes into the first processor of sound; what comes out of the
    // last (the voice's own sound through it, its heads, its own voices) is heard in each place the voice was
    const heard = played.filter((o) => loudest(levelIn(o)) > 0);
    out.push(...played.filter((o) => !heard.includes(o)));
    if (!heard.length) continue;
    const spots = placesOf(
      heard.filter((o) => o.voice === heard[0]!.voice),
      heardAt,
    );
    const ways = spots.map((b) => entered(b, over([1, 1], unit(b.voice))));
    const into = its.filter((o) => o.through.includes(sound.dry));
    for (const o of heard) {
      if (heardAt(o) !== heardAt(spots[0]!)) continue;
      const k = over(over(levelIn(o), unit(o.voice)), over(levelIn(spots[0]!), unit(spots[0]!.voice)));
      for (const [j, p] of into.filter((x) => x.voice === o.voice).entries()) {
        const { gains, parts, through, mixes, places } = entered(p, k);
        const mine = { ...o, gains, parts, through, mixes, places, id: `${o.id}:${sound.head}${j ? `:${j}` : ''}` };
        out.push(...readOf(mine).map((x) => ({ ...x, silent: true, midi: undefined, id: `${mine.id}:read` })));
        if (!p.silent) out.push(...ways.map((way, i) => ({ ...along(mine, way), ...(i ? { id: `${mine.id}:way${i}` } : {}), ...(i || j ? { midi: undefined } : {}) })));
      }
    }
    for (const p of all.outputs)
      if (p.through.includes(sound.head) && !of(voice)(p)) {
        out.push(...readOf(p).map((x) => ({ ...x, silent: true })));
        out.push(...ways.map((way, i) => ({ ...along(p, way), id: `${p.id}:way${i}`, ...(spots[i]!.silent ? { silent: true } : {}) })));
      }
    for (const x of all.rings) if (x.through.includes(sound.head)) rings.push(...readOf(x), ...ways.map((way) => along(x, way)));
  }
  return { outputs: out, rings, ...(stages.length ? { stages } : {}) };
}

/** An output's gains where it is heard: on the cards, or in the first mix read by name that hears it. */
const levelIn = (o: Output): Pair => (loudest(o.gains) ? o.gains : ((o.mixes ?? []).find((m) => m.read)?.gains ?? [0, 0]));
/** Where an output's sound is heard, whatever notes it plays. */
const heardAt = (o: Output): string => JSON.stringify([o.parts.map((x) => x.sink), o.through, o.silent]);

/** Where an output is heard: its cards, the instruments it plays through, a tape's head, its MIDI entries. */
const placeOf = (o: Output): string => JSON.stringify([o.parts.map((x) => x.sink), o.through, o.tape?.head, o.silent, (o.midi ?? []).map((m) => [m.card, m.mix])]);

/**
 * The places a voice is played, one for all its lines that go the same way (the loudest of them: how much softer another
 * is, its notes say already).
 */
function placesOf(outputs: readonly Output[], placeOf: (o: Output) => string): Output[] {
  const by = new Map<string, Output>();
  for (const o of outputs) {
    const was = by.get(placeOf(o));
    if (!was || levelOf(o) > levelOf(was)) by.set(placeOf(o), o);
  }
  return [...by.values()];
}

/** Does a voice play some of its lines in one place and others in another? What a processor makes of them has no one place. */
function parted(outputs: readonly Output[], placeOf: (o: Output) => string): boolean {
  const lines = new Map<string, Set<string>>();
  for (const o of outputs) lines.set(`${o.voice} ${placeOf(o)}`, (lines.get(`${o.voice} ${placeOf(o)}`) ?? new Set()).add(lineOf(o)));
  const all = new Map<string, Set<string>>();
  for (const o of outputs) all.set(o.voice, (all.get(o.voice) ?? new Set()).add(lineOf(o)));
  return [...lines].some(([k, l]) => l.size !== all.get(k.split(' ')[0]!)!.size);
}
