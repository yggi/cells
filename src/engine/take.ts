/**
 * A take written (decision 126, #1078): a control's moves, made while the piece plays, kept in its text as the line law
 * L27 names (decision 122 §4). A played `free()` becomes its range moved by a held line, `lpf=200..5000 * &vLpfTake`,
 * and a knob (decision 123) is given that line by reference, `from synth(cutoff=&bassCutoffTake)`. The line holds each
 * move's value on the piece's grid, `TAKE_GRID` steps to a whole note (`step=64n`), its equal neighbours merged (`.42@12`), so
 * a performance whose moves fall on the grid is, played back, the performance itself; off it, the error is at most one
 * grid step's motion. A control read as notes start (decision 127) is written the same way, a tempo's and a swing's on
 * the grid the moves place (decision 130), and a gain in a mix by reference to a line of its levels, each move held
 * from the first note it moves; what the text can't hold is named in `problems` (#1145).
 */
import { compileSource } from './compile';
import { clocking, readAmountsBy } from './clocking';
import { MAX_REPS } from './parser/scanner';
import { perSecond } from './parser/units';
import { freeList } from './held';
import { knobsOf, withFromArgs } from './instrument';
import { pieceTime } from './duration';
import { codeShifts, type CompileOptions, type CompileResult } from './program';
import { createRenderer } from './render';
import { movesOf, type Moves } from './moves';
import { eventsBetween, plan } from './realize';

/** Steps of a take's line to a whole note: 64 to a bar of 4/4 (`step=64n`). */
export const TAKE_GRID = 64;
/** Steps a second of a take's line in a piece with no meter: 64 to a bar of 4/4 at 120 bpm. */
export const TAKE_GRID_RATE = 32;

/** A control moved: it holds `value` from `at` seconds of the piece on, in the control's own units. */
export interface TakeMove {
  readonly at: number;
  readonly value: number;
}

export interface Takes {
  /** A played `free()`'s moves, by its place among the code's free()s (`controlsOf`, `set`'s `free`). */
  readonly frees?: ReadonlyMap<number, readonly TakeMove[]>;
  /** A knob's moves, by the cell that holds it (`knobsOf`'s `cell`, `knob`'s `cell`). */
  readonly knobs?: ReadonlyMap<string, readonly TakeMove[]>;
}

export interface TakeOptions {
  /** Seconds the performance lasted: the line holds the last move to here at least (its last move's time where left out). */
  readonly seconds?: number;
  /** How the source compiles (its `from` lines' fragments). */
  readonly compile?: CompileOptions;
}

export interface TakeWritten {
  readonly text: string;
  /** The lines written, by the cell each defines: its grid and its values. */
  readonly lines: ReadonlyMap<string, { readonly step: string; readonly values: readonly number[] }>;
  /** What couldn't be written, and why. */
  readonly problems: readonly string[];
}

const num = (x: number) => String(+x.toPrecision(6));
// (a note-start control's share as the number it is: a tempo or a swing written shorter drifts the time a performance
// kept, and an onset that drifts by a billionth of a frame lands on the next one, #1102)
const fine = (x: number) => String(x);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The value in force at a time: the last move at or before it, else the value it started from. */
const valueAt = (moves: readonly TakeMove[], t: number, from: number) => {
  let v = from;
  for (const m of moves) if (m.at <= t + 1e-9) v = m.value;
  return v;
};

/** A line's braid: each value held for its run of grid steps, equal neighbours merged (`v@k`). */
function braidOf(values: readonly number[], write = num): string {
  const out: string[] = [];
  for (let i = 0; i < values.length;) {
    let j = i;
    while (j + 1 < values.length && j - i + 1 < MAX_REPS && values[j + 1] === values[i]) j++;
    const k = j - i + 1;
    out.push(k === 1 ? write(values[i]!) : `${write(values[i]!)}@${k}`);
    i = j + 1;
  }
  return out.join(' ');
}

/**
 * The text with each control's take written (decision 126). The grid is the piece's own, read from a line written on
 * it: a swing, a tempo moved or a motor place its steps as they place any `64n`. Its length runs to the later of the
 * performance's end and the piece's (where the piece ends), the last value held there; a loop comes round with it.
 */
export function withTake(source: string, result: CompileResult, takes: Takes, options: TakeOptions = {}): TakeWritten {
  const problems: string[] = [];
  const lines = new Map<string, { step: string; values: number[] }>();
  const names = new Set(result.cells.keys());
  const fresh = (base: string) => {
    let name = base;
    for (let i = 2; names.has(name); i++) name = `${base}${i}`;
    names.add(name);
    return name;
  };
  // the note-start free()s written (#1102): a meter's tempo, `step=free(120bpm, 60..180)` → `step=60..180bpm * &barStepTake`,
  // and its swing's share, `swing=8n:free(.55, .5..2/3)` → `swing=8n:0.5..0.6666666666666666 * &barSwingTake`
  const frees = freeList(result);
  const live = takes.frees?.size ? new Set(createRenderer(result, codeShifts(result)).live) : new Set<number>();
  const owners = new Map(frees.map((f) => [f, [...result.cells.values()].find((c) => c.frees.includes(f))] as const));
  const refused = new Map<number, string>();
  const own = source.split('\n').length;
  /**
   * Whether a number a set moves is a length its notes read as they start, given as a time (decision 154): a slide's, an
   * envelope's, which the take's text reads at the tempo in force too. An echo's or a compressor's is the sound's own as it
   * goes, which a set changes at a window and a text as its tempo moves: not the same (#1120).
   */
  const follows = (path: string) => {
    const [root, name, at, key] = path.split('\0');
    if (root === 'outputs') return at === 'envelope';
    const c = result.cells.get(name!);
    return at === 'units' ? Object.keys(c?.paramClocks ?? {}).length > 0 && c!.map?.kind === 'adsr' : (key ?? at) === 'glide' && !!c?.paramClocks.glide;
  };
  const startsOf = (i: number) => {
    const f = frees[i];
    // (a fragment's copy's: its line is the fragment's, not one of the piece's to write a take in)
    if (f && f.span.line > own) {
      refused.set(i, "it is a fragment's own, on no line of the piece: pass it on the line that takes the fragment");
      return null;
    }
    const owner = f && owners.get(f);
    // (a meter's own rate or swing, or a tempo cell's or a swing cell's a meter reads: `&bar meter("4/4") step=&tempo
    // swing=&swing`, #290)
    const meters = owner ? [...result.cells.values()].filter((c) => c.meter) : [];
    const reads = owner && meters.some((c) => c.step?.driver === owner.name && !c.step.cycle && !c.step.whole);
    const swings = owner && meters.some((c) => c.swingFrom === owner.name);
    if (!f || live.has(i) || !owner) return null;
    // (or a line's own rate, read at each of its steps, #1145, its laps' too, decision 154: a line no meter reads)
    const ownRate = (f.key === 'step' || (f.key === 'loop' && typeof owner.params.body !== 'string')) && !owner.meter && !reads;
    const clock = owner.meter || (reads && !ownRate && f.key === 'step') || (swings && f.param === 'swing') || ownRate;
    if (clock && (f.key === 'step' || f.key === 'loop') && f.unit !== undefined && (f.unit === '' || f.unit in { bpm: 1, hz: 1, min: 1 })) {
      // (a set that moves more than the clocks moves what a take holds: not written; a length given as a time that follows
      // its tempo, a delay in note values, does so in the take too, decision 154)
      const m = movesOf(source, result, i, f, { ...(options.compile ? { compile: options.compile } : {}) });
      const more = 'paths' in m ? m.paths.filter((x) => !/^clocks\0[^\0]+\0perSecond$/.test(x) && !/^cells\0[^\0]+\0freq$/.test(x) && !follows(x)) : [];
      if (more.length) {
        const said = more.map((x) =>
          x
            .split('\0')
            .slice(1)
            .join(' ')
            .replace(/^(\S+) params (\S+)$/, '$2= on &$1'),
        );
        refused.set(i, `a set on it moves ${said.join(', ')} too: a set moves it at once, a text as the tempo moves (decision 154)`);
        return null;
      }
      return { kind: 'tempo' as const, f, owner, patch: null, own: ownRate };
    }
    if (clock && f.key === 'param' && f.param === 'swing') return { kind: 'swing' as const, f, owner, patch: null };
    // (any other played free() read as notes start, a gain, a depth, an axis: a share of its range, as a set moves it)
    if (!f.played) return null;
    const m = movesOf(source, result, i, f, { ...(options.compile ? { compile: options.compile } : {}) });
    if ('why' in m) {
      refused.set(i, `a set on it is a load: ${m.why.replace(/: a load moves it$/, '')} (decision 127)`);
      return null;
    }
    return { kind: 'share' as const, f, owner, patch: m.patch };
  };
  const starts = [...(takes.frees ?? [])].flatMap(([i, moves]) => {
    const s = startsOf(i);
    return s ? [{ i, moves: [...moves].sort((a, b) => a.at - b.at), ...s }] : [];
  });
  // (the grid, as the piece places it: a probe line on 64n, its clock's map, its tempo and its swing as the moves place them)
  const probe = fresh('takeGrid');
  // (each line holding the free()'s value as written, as its take's first does: what a reading with no time holds)
  const firstOf = (x: (typeof starts)[number]) => {
    const [lo, hi] = endsOf(x.f, x.kind);
    return fine((x.kind === 'swing' ? exactShare : plainShare)(Math.min(x.f.hi, Math.max(x.f.lo, x.f.value)), lo, hi));
  };
  const clocks = starts.filter((x) => x.kind !== 'share');
  const probeText = rewritten(
    `${source}\n&${probe} hold step=${TAKE_GRID}n 0`,
    clocks.map((x) => ({ span: x.f.span, text: `${rangeOf(x.f, x.kind)} * &${probe}${x.i}` })),
    clocks.map((x) => `&${probe}${x.i} hold step=${TAKE_GRID}n ${firstOf(x)}`),
  );
  const probed = compileSource(probeText, undefined, options.compile);
  const statics = codeShifts(probed);
  if (starts.length) {
    const read = (meter: string, amount: string, t: number) => {
      // (a tempo cell's moves read for the meter that reads it: `step=&tempo`, its chain the ratio of the two ranges)
      // (and a swing cell's: `swing=&swing`)
      const by = amount === 'tempo' ? probed.cells.get(meter)?.step?.driver : probed.cells.get(meter)?.swingFrom;
      const x = starts.find((y) => (y.owner.name === meter || y.owner.name === by) && (amount === 'tempo' ? y.kind === 'tempo' : amount === 'swing' && y.kind === 'swing'));
      if (!x) return NaN;
      const v = Math.min(x.f.hi, Math.max(x.f.lo, valueAt(x.moves, t, x.f.value)));
      if (x.kind === 'swing') return v;
      const range = probed.cells.get(meter)?.tempoMoves?.range;
      return range ? (perSecond(v, x.f.unit) * range[0]) / perSecond(endsOf(x.f, 'tempo')[0], x.f.unit) : NaN;
    };
    readAmountsBy(probed, statics, read);
  }
  const clock = probed.cells.get(probe)?.clock;
  let at: (k: number) => number = (k) => k / TAKE_GRID_RATE;
  let step = String(TAKE_GRID_RATE);
  let stepAt: (t: number) => number = (t) => t * TAKE_GRID_RATE;
  if (clock)
    try {
      const map = clocking(probed, statics).map(clock);
      if (Number.isFinite(map.q(1)) && map.q(1) > 0) {
        at = (k) => map.q(k);
        stepAt = (t) => map.stepAt(t);
        step = `${TAKE_GRID}n`;
      }
    } catch {
      // (no meter for a 64n to lean on: the grid is in seconds)
    }
  const moved = [...(takes.frees?.values() ?? []), ...(takes.knobs?.values() ?? [])].flat();
  const last = Math.max(options.seconds ?? 0, ...moved.map((m) => m.at));
  const ends = pieceTime(result).ends;
  const until = Math.max(last, ends !== null && Number.isFinite(ends) ? ends : 0);
  // (steps to cover it, at least one past the last move: whole notes of them on the piece's grid)
  const steps = Math.max(1, Math.ceil(stepAt(until) - 1e-9) + 1);
  const count = step === `${TAKE_GRID}n` ? Math.ceil(steps / TAKE_GRID) * TAKE_GRID : steps;
  const valuesOf = (moves: readonly TakeMove[], from: number) => {
    const sorted = [...moves].sort((a, b) => a.at - b.at);
    return Array.from({ length: count }, (_, k) => valueAt(sorted, at(k), from));
  };

  const edits: { line: number; col: number; len: number; text: string; after: string }[] = [];
  // the played free()s: `lpf=free(800, 200..5000)` → `lpf=200..5000 * &vLpfTake`, its line the shares of the range
  if (takes.frees?.size) {
    for (const [i, moves] of takes.frees) {
      const f = frees[i];
      if (!f) {
        problems.push(`free() #${i}: there is no such free()`);
        continue;
      }
      const start = starts.find((x) => x.i === i);
      if (start?.kind === 'share') {
        // (an axis, a parameter: its range moved by the line of its shares, `sync=0..1 * &take`; a gain in a mix, which
        // reads a cell and no range, by the line of its values as levels, `[&x * &take]`; where neither compiles, why)
        const name = fresh(`${start.owner.name}${cap(f.param ?? f.key)}Take`);
        // (a body's tuning is its range in hertz times a line, read as it rings, #1145; another lap's rate has no form)
        const body = f.key === 'loop' && typeof start.owner.params.body === 'string';
        // (a set at a note's start is heard on the notes that start from it on: each move held from the first note it moves
        // that starts at or after it, so the line steps where a note starts, never inside one under way; a body rings
        // between its strikes, and its tuning is held from the move)
        const onsets = body ? [] : movedOnsets(result, start.patch!, f, until);
        const heard = moves.map((m) => ({ ...m, at: onsets.find((t) => t >= m.at - 1e-9) ?? m.at }));
        const forms = (f.key === 'gain' ? ['values'] : f.key === 'step' ? [] : ['range']).map((form) => {
          const values = valuesOf(heard, f.value).map((v) => Math.min(f.hi, Math.max(f.lo, v)));
          return form === 'range' ? { values: values.map((v) => exactShare(v, f.lo, f.hi)), text: `${num(f.lo)}..${num(f.hi)}${f.unit} * &${name}` } : { values, text: `&${name}` };
        });
        // (a line of values read as levels, `map=amp`, as `&heldLevel` is: unmapped, its numbers would be pitches)
        const head = (form: { text: string }) => `&${name}${form.text.startsWith('&') ? ' map=amp' : ''} hold step=${step}`;
        let why = forms.length ? '' : `${f.key}= is a rate here, and a cell there is a clock, another meaning`;
        const form = forms.find((x) => {
          const edit = { span: f.span, text: x.text };
          const tried = compileSource(rewritten(source, [edit], [`${head(x)} ${braidOf(x.values, fine)}`]), undefined, options.compile);
          const error = tried.diagnostics.find((d) => d.severity === 'error');
          why ||= error?.message ?? '';
          return !error;
        });
        if (!form) {
          problems.push(`free() #${i} (line ${f.span.line}): its take isn't written: a cell can't move it there (${why.replace(/\s+/g, ' ').slice(0, 160)}) (decisions 078, 127)`);
          continue;
        }
        lines.set(name, { step, values: form.values });
        edits.push({ line: f.span.line, col: f.span.col, len: f.span.len, text: form.text, after: `${head(form)} ${braidOf(form.values, fine)}` });
        continue;
      }
      if (start) {
        const name = fresh(`${start.owner.name}${start.kind === 'tempo' ? 'Step' : 'Swing'}Take`);
        const [lo, hi] = endsOf(f, start.kind);
        // (a line's own rate is read at each of its steps: each move written on the first step of the take's grid past the
        // line's step before the one it is heard on, so that step reads it and the one before doesn't, #1145)
        let heard: readonly TakeMove[] = moves;
        if ('own' in start && start.own) {
          const lm = clocking(probed, statics).map(start.owner.name);
          heard = moves.map((m) => {
            const n = Math.ceil(lm.stepAt(m.at) - 1e-9);
            const on = lm.q(n);
            const k = Math.floor(stepAt(lm.q(n - 1)) + 1e-9) + 1;
            return { ...m, at: at(k) <= on + 1e-9 ? at(k) : on };
          });
        }
        const values = valuesOf(heard, f.value).map((v) => (start.kind === 'swing' ? exactShare : plainShare)(Math.min(f.hi, Math.max(f.lo, v)), lo, hi));
        lines.set(name, { step, values });
        edits.push({
          line: f.span.line,
          col: f.span.col,
          len: f.span.len,
          text: `${rangeOf(f, start.kind)} * &${name}`,
          after: `&${name} hold step=${step} ${braidOf(values, fine)}`,
        });
        continue;
      }
      if (refused.has(i)) {
        problems.push(`free() #${i}${f.span.line > own ? '' : ` (line ${f.span.line})`}: its take isn't written: ${refused.get(i)}`);
        continue;
      }
      if (!live.has(i) || f.key !== 'param' || !f.param) {
        problems.push(
          `free() #${i} (line ${f.span.line}): its take isn't written yet: only a free() a renderer moves live (a filter's, a send), a meter's tempo or its swing's share is (decisions 126, 130)`,
        );
        continue;
      }
      const owner = [...result.cells.values()].find((c) => c.frees.includes(f));
      const name = fresh(`${owner?.name ?? 'take'}${cap(f.param)}Take`);
      const span = f.hi - f.lo;
      const values = valuesOf(moves, f.value).map((v) => Math.min(1, Math.max(0, (v - f.lo) / span)));
      lines.set(name, { step, values });
      edits.push({ line: f.span.line, col: f.span.col, len: f.span.len, text: `${num(f.lo)}..${num(f.hi)} * &${name}`, after: `&${name} hold step=${step} ${braidOf(values)}` });
    }
  }
  // the knobs: `from synth(cutoff=.42)` → `from synth(cutoff=&bassCutoffTake)`, its line the knob's own numbers
  const byLine = new Map<number, { id: string; args: [string, string][]; after: string[] }>();
  if (takes.knobs?.size) {
    const knobs = knobsOf(result);
    for (const [cell, moves] of takes.knobs) {
      const k = knobs.find((x) => x.cell === cell);
      if (!k) {
        problems.push(`${cell}: no knob of the piece is held there`);
        continue;
      }
      const t = result.takes![k.take]!;
      const name = fresh(`${k.address.split('.')[0]}${cap(k.name)}Take`);
      const values = valuesOf(moves, k.value);
      lines.set(name, { step, values });
      const entry = byLine.get(t.span.line) ?? { id: t.id, args: [], after: [] };
      entry.args.push([k.name, `&${name}`]);
      entry.after.push(`&${name} hold step=${step} ${braidOf(values)}`);
      byLine.set(t.span.line, entry);
    }
  }

  const text = source.split('\n');
  const added = new Map<number, string[]>();
  // (each span rewritten from the end of its line backwards, so the earlier ones stay where they are)
  for (const e of [...edits].sort((a, b) => a.line - b.line || b.col - a.col)) {
    const l = text[e.line - 1]!;
    text[e.line - 1] = l.slice(0, e.col - 1) + e.text + l.slice(e.col - 1 + e.len);
    added.set(e.line, [...(added.get(e.line) ?? []), e.after]);
  }
  for (const [line, { id, args, after }] of byLine) {
    text[line - 1] = withFromArgs(text[line - 1]!, id, args);
    added.set(line, [...(added.get(line) ?? []), ...after]);
  }
  const out: string[] = [];
  text.forEach((l, i) => out.push(l, ...(added.get(i + 1) ?? [])));
  return { text: out.join('\n'), lines, problems };
}

const plainShare = (v: number, lo: number, hi: number) => Math.min(1, Math.max(0, (v - lo) / (hi - lo)));

/**
 * The share of `lo..hi` a range scaled by it reads back as `v` exactly, `lo + (hi − lo) × x`, where a few of the
 * nearest numbers hold one (#1102): a swing's 2/3 played as the set's 2/3, not a bit off it, which places its notes a
 * fraction of a frame apart. Else the plain share.
 */
function exactShare(v: number, lo: number, hi: number): number {
  const x = plainShare(v, lo, hi);
  const bits = new Float64Array(1);
  const word = new BigInt64Array(bits.buffer);
  for (const d of [0n, 1n, -1n, 2n, -2n, 3n, -3n, 4n, -4n]) {
    bits[0] = x;
    if (x > 0) word[0] = word[0]! + d;
    const y = bits[0]!;
    if (y >= 0 && y <= 1 && lo + (hi - lo) * y === v) return y;
  }
  return x;
}

/** A note-start free()'s range's ends as written (#1102): a tempo's in its unit, a share's as the number it is. */
function endsOf(f: { readonly lo: number; readonly hi: number }, kind: 'tempo' | 'swing' | 'share'): [number, number] {
  return kind !== 'swing' ? [+num(f.lo), +num(f.hi)] : [+fine(f.lo), +fine(f.hi)];
}

/** The range a note-start free() is written as: `60..180bpm`, `0.5..0.6666666666666666`. */
function rangeOf(f: { readonly lo: number; readonly hi: number; readonly unit?: string }, kind: 'tempo' | 'swing' | 'share'): string {
  const [lo, hi] = endsOf(f, kind);
  const write = kind === 'swing' ? fine : num;
  return `${write(lo)}..${write(hi)}${kind === 'swing' ? '' : (f.unit ?? '')}`;
}

/** A text with spans replaced and lines added at its end. */
function rewritten(text: string, edits: readonly { span: { line: number; col: number; len: number }; text: string }[], added: readonly string[]): string {
  const lines = text.split('\n');
  for (const e of [...edits].sort((a, b) => a.span.line - b.span.line || b.span.col - a.span.col)) {
    const l = lines[e.span.line - 1]!;
    lines[e.span.line - 1] = l.slice(0, e.span.col - 1) + e.text + l.slice(e.span.col - 1 + e.span.len);
  }
  return [...lines, ...added].join('\n');
}

/**
 * The starts of the notes a note-start control moves, to `until` seconds: the notes the piece plays with it at another
 * value of its range that differ from those it plays as written, sorted; where none differs (a performer's width, which
 * no event carries), every note's start.
 */
function movedOnsets(
  result: CompileResult,
  patch: Extract<Moves, { patch: unknown }>['patch'],
  f: { readonly value: number; readonly lo: number; readonly hi: number },
  until: number,
): number[] {
  const other = f.value === f.lo + (f.hi - f.lo) * 0.31 ? f.lo + (f.hi - f.lo) * 0.77 : f.lo + (f.hi - f.lo) * 0.31;
  const at = (r: CompileResult) => eventsBetween(plan(r, codeShifts(r)), 0, until + 1e-6);
  const a = at(result);
  const b = at(patch(other));
  const out = new Set<number>();
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (JSON.stringify(a[i]) !== JSON.stringify(b[i])) out.add(a[i]!.at);
  // (a control no event carries, a performer's width read at each note's start by a frontend: every note's start)
  if (!out.size) for (const e of a) out.add(e.at);
  return [...out].sort((x, y) => x - y);
}
