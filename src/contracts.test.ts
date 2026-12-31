/**
 * The family's contracts (yggi/music-commons `contracts/`), run against the parts of them cells implements: `euclid`
 * (Bjorklund's set, the turn, and the canonical set behind `scale(tonic, phase)`), `notes` (C4 = 60, A4 = 440 Hz),
 * `meter` (what each signature names, and the levels of its steps) and `swing` (where a swung meter's steps play).
 * `song` (clips, scenes and their order), each song written as sections and a selector over them, decisions 016 and 032.
 * And `pitch-colour` (a pitch's colour, version 2), which cells writes and its frontends read.
 * The vectors are copied into `fixtures/contracts/`, each with a `lifted` line naming the hub and the commit it came
 * from; the hub's README for each contract is the rule. A vector that disagrees with cells is recorded here as what
 * cells does, not changed in cells: a change to what the language means is a decision, not a test's.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bjorklund, groupingOf, meterLevels } from './engine/parser/generators';
import { parse } from './engine/parser';
import { compileSource } from './engine/compile';
import { codeShifts, noteFrequency } from './engine/program';
import { eventsBetween, plan } from './engine/realize';
import { noteOf } from './engine/midi';
import { keyName, keyOf } from './engine/miditext';
import { even, midiOf, noteName, pitchOfName, scan as scanOf } from './theory/modes';
import { pitchColour } from './theory/pitchcolour';

interface Contract<V> {
  readonly lifted: string;
  readonly contract: string;
  readonly version: number;
  readonly vectors: readonly V[];
}
const contract = <V>(name: string): Contract<V> => JSON.parse(readFileSync(new URL(`../fixtures/contracts/${name}.json`, import.meta.url), 'utf8'));

interface EuclidVector {
  readonly k: number;
  readonly n: number;
  readonly even: readonly number[];
  readonly bjorklund: readonly number[];
  readonly offset: number;
}
interface MeterVector {
  readonly groups: readonly number[];
  readonly levels: readonly number[];
  readonly positions: readonly number[];
  readonly grades: string;
}
interface SwingVector {
  readonly name: string;
  readonly groups: readonly number[];
  readonly swing: readonly { readonly level: '8n' | '16n'; readonly share: number }[];
  readonly s?: number;
  readonly onsets: readonly number[];
}
interface NoteVector {
  readonly midi: number;
  readonly pc: number;
  readonly octave: number;
  readonly sharp: string;
  readonly flat: string;
  readonly hz: number;
}

/** A set of positions turned right by t: onset j moves to j + t, mod n (the contract's turn). */
const turn = (set: readonly number[], t: number, n: number) => set.map((j) => (((j + t) % n) + n) % n).sort((a, b) => a - b);
/** The positions of a pattern's hits. */
const onsets = (hits: readonly boolean[]) => hits.flatMap((hit, j) => (hit ? [j] : []));
/** The positions of a braid's notes, as written in the language. */
const written = (src: string) => {
  const r = parse(`&t ${src}`);
  expect(r.diagnostics, src).toEqual([]);
  const b = r.cells[0].braid;
  return b.kind === 'list' ? b.tokens.flatMap((t, j) => (t.atom.kind === 'rest' ? [] : [j])) : null;
};

describe('the euclid contract (music-commons contracts/euclid, version 1)', () => {
  const euclid = contract<EuclidVector>('euclid');
  const pairs = euclid.vectors;

  it('is the version cells passes, every 0 ≤ k ≤ n ≤ 16, lifted with its source named', () => {
    expect([euclid.contract, euclid.version]).toEqual(['euclid', 1]);
    expect(euclid.lifted).toMatch(/^Lifted from yggi\/music-commons contracts\/euclid\/vectors\.json @ [0-9a-f]{7,40}$/);
    expect(pairs.length).toBe(Array.from({ length: 16 }, (_, i) => i + 2).reduce((a, b) => a + b));
    // (the two sets differ by a turn for 46 of the 120 pairs with 1 ≤ k < n ≤ 16: the vectors can tell them apart)
    expect(pairs.filter((v) => v.k >= 1 && v.k < v.n && v.offset !== 0).length).toBe(46);
  });

  it('bjorklund(k, n) is Bjorklund’s set, for every pair', () => {
    for (const v of pairs) expect(onsets(bjorklund(v.k, v.n)), `${v.k} of ${v.n}`).toEqual(v.bjorklund);
  });

  it('euclid(k, n, r) as written is Bjorklund’s set turned right by r, and so the canonical set turned by r + offset', () => {
    for (const v of pairs)
      for (let r = 0; r < v.n; r++) {
        const at = written(`euclid(${v.k}, ${v.n}, ${r})`);
        expect(at, `euclid(${v.k}, ${v.n}, ${r})`).toEqual(turn(v.bjorklund, r, v.n));
        expect(at, `euclid(${v.k}, ${v.n}, ${r}) against even(${v.k}, ${v.n}, ${r} + ${v.offset})`).toEqual(turn(v.even, r + v.offset, v.n));
      }
  });

  it('x(k, n, r) on a step strikes the same parts of it as euclid(k, n, r)', () => {
    for (const v of pairs)
      for (let r = 0; r < v.n; r++) {
        const r1 = parse(`&t 0(${v.k},${v.n},${r})`);
        expect(r1.diagnostics).toEqual([]);
        const b = r1.cells[0].braid;
        const atom = b.kind === 'list' ? b.tokens[0].atom : null;
        const hits = atom?.kind === 'seq' ? atom.euclid?.hits : undefined;
        expect(hits, `0(${v.k},${v.n},${r})`).toEqual(turn(v.bjorklund, r, v.n));
      }
  });

  it('the language’s even(k, n, k − 1) is the canonical set, for every vector with k ≥ 1 (decision 072)', () => {
    for (const v of pairs.filter((x) => x.k >= 1)) {
      const r = parse(`&t even(${v.k}, ${v.n}, ${v.k - 1})`);
      expect(r.diagnostics, `even(${v.k}, ${v.n}, ${v.k - 1})`).toEqual([]);
      const b = r.cells[0].braid;
      expect(b.kind === 'scan' ? scanOf(b.steps).positions : null, `even(${v.k}, ${v.n}, ${v.k - 1})`).toEqual(turn(v.even, 0, v.n));
    }
  });

  it('theory’s even(k, n, phase) is the canonical set at phase k − 1, turned right by t at phase k − 1 + t·k', () => {
    // (cells' own form of the canonical set: floor((j·n + phase) / k), which `scale(tonic, phase)` reads; its phases
    // step one onset at a time, so a whole turn is k of them, and phase 0 is the darkest mode, not the canonical set)
    for (const v of pairs)
      for (let t = 0; t < v.n; t++) expect(turn(even(v.k, v.n, v.k - 1 + t * v.k), 0, v.n), `even(${v.k}, ${v.n}, ${v.k - 1 + t * v.k})`).toEqual(turn(v.even, t, v.n));
  });
});

describe('the notes contract (music-commons contracts/notes, version 1)', () => {
  const notes = contract<NoteVector>('notes');
  const keys = notes.vectors;
  const ascii = (name: string) => name.replace(/♯/g, '#').replace(/♭/g, 'b');

  it('is the version cells passes, all 128 note numbers, lifted with its source named', () => {
    expect([notes.contract, notes.version]).toEqual(['notes', 1]);
    expect(notes.lifted).toMatch(/^Lifted from yggi\/music-commons contracts\/notes\/vectors\.json @ [0-9a-f]{7,40}$/);
    expect(keys.map((v) => v.midi)).toEqual(Array.from({ length: 128 }, (_, i) => i));
  });

  it('a note name, sharp or flat, is its frequency at A4 = 440 (noteFrequency, within 0.001 Hz)', () => {
    for (const v of keys)
      for (const name of [v.sharp, v.flat]) {
        expect(Math.abs(noteFrequency(name)! - v.hz), name).toBeLessThan(0.001);
      }
  });

  it('a frequency is its note number (noteOf, midiOf: C4 = 60, A4 = 69)', () => {
    for (const v of keys) {
      const { note, cents } = noteOf(v.hz);
      expect(note, `${v.hz} Hz`).toBe(v.midi);
      expect(Math.abs(cents)).toBeLessThan(0.1);
      expect(Math.abs(midiOf(v.hz) - v.midi)).toBeLessThan(0.001);
    }
  });

  it('a name or a number is its key in MIDI text (keyOf), and a name is its semitones from C4 in the parser (pitchOfName)', () => {
    for (const v of keys) {
      expect(keyOf(String(v.midi))).toBe(v.midi);
      for (const name of [v.sharp, v.flat]) {
        expect(keyOf(name), name).toBe(v.midi);
        expect(pitchOfName(name), name).toBe(v.midi - 60);
      }
    }
  });

  it('a note name in a braid is its pitch, as semitones from C4 (C, F#, Bb3 …; pitched, whatever the tables)', () => {
    for (const v of keys)
      for (const name of [v.sharp, v.flat]) {
        const r = parse(`&t ${name}`);
        expect(r.diagnostics, name).toEqual([]);
        const b = r.cells[0].braid;
        expect(b.kind === 'list' ? b.tokens[0].atom : null, name).toEqual({ kind: 'note', value: v.midi - 60, alter: 0, pitched: true });
      }
  });

  it('a note name as a rate is its frequency: &a loop=<name> turns at its Hz', () => {
    for (const v of keys)
      for (const name of [v.sharp, v.flat]) {
        const r = compileSource(`&a loop=${name}`);
        expect(
          r.diagnostics.filter((d) => d.severity === 'error'),
          name,
        ).toEqual([]);
        expect(Math.abs(r.cells.get('a')!.freq - v.hz), name).toBeLessThan(0.001);
      }
    // (and a voice alone on an audible one plays it: the smallest piece, decision 028)
    const r = compileSource('&a loop=C#4');
    expect(r.diagnostics).toEqual([]);
    expect(Math.abs(eventsBetween(plan(r, codeShifts(r)), 0, 1, true)[0].freq - keys[61].hz)).toBeLessThan(0.001);
  });

  it('…and a natural note in octave −1 too: loop=C-1 … B-1 are notes 0 … 11, and an upper-case word is still an environment name', () => {
    for (const [i, name] of ['C-1', 'D-1', 'E-1', 'F-1', 'G-1', 'A-1', 'B-1'].entries()) {
      const r = compileSource(`&a loop=${name}`);
      expect(
        r.diagnostics.filter((d) => d.severity === 'error'),
        name,
      ).toEqual([]);
      expect(Math.abs(r.cells.get('a')!.freq - noteFrequency(name)!), name).toBeLessThan(0.001);
      expect(keyOf(name), name).toBe([0, 2, 4, 5, 7, 9, 11][i]);
    }
    for (const word of ['SAMPLE_RATE', 'A', 'B1B', 'C2_X']) expect(parse(`&a loop=${word}`).cells[0].step, word).toMatchObject({ kind: 'env', name: word });
  });

  it('a note number’s name (keyName, noteName) has the contract’s pitch class and octave, and is its sharp or its flat label', () => {
    for (const v of keys) {
      expect(keyName(v.midi)).toMatch(new RegExp(`^[A-G][#b]?${v.octave}$`));
      expect([v.sharp, v.flat], `${v.midi}`).toContain(keyName(v.midi));
      expect([v.sharp, v.flat], `${v.midi}`).toContain(ascii(noteName(v.hz)));
    }
  });

  it('…but neither column alone: cells names C# Eb F# Ab Bb, a mixed set (recorded, not a failure: the contract fixes labels, and cells’ choice is its own)', () => {
    // The contract's plain names are two columns, all sharps and all flats; cells writes one name for each pitch class,
    // sharps for C# and F#, flats for Eb, Ab and Bb, in MIDI text (keyName) and in theory (noteName, with ♯ and ♭).
    // It reads both columns everywhere (above); it writes neither column whole.
    const mixed = keys.slice(60, 72).map((v) => keyName(v.midi));
    expect(mixed).toEqual(['C4', 'C#4', 'D4', 'Eb4', 'E4', 'F4', 'F#4', 'G4', 'Ab4', 'A4', 'Bb4', 'B4']);
    expect(keys.slice(60, 72).map((v) => ascii(noteName(v.hz)))).toEqual(mixed);
    expect(mixed).not.toEqual(keys.slice(60, 72).map((v) => v.sharp));
    expect(mixed).not.toEqual(keys.slice(60, 72).map((v) => v.flat));
  });
});

describe('the meter contract (music-commons contracts/meter, version 2)', () => {
  const meter = contract<MeterVector>('meter') as Contract<MeterVector> & { names: Record<string, number[]>; stepsPerEighth: number; sizes: number[] };
  const of = (groups: readonly number[]) => meter.vectors.find((v) => v.groups.join('+') === groups.join('+'))!;
  /** The steps a pulse that make the contract's 2 to the eighth: 2 an eighth, 4 a quarter, 8 a half. */
  const subOf = (unit: number) => (unit >= 8 ? 2 : 16 / unit);
  /** A meter's numbers as cells writes them in its braid. */
  const numbers = (text: string) => {
    const r = parse(`&bar meter(${text})`);
    expect(r.diagnostics, text).toEqual([]);
    const b = r.cells[0].braid;
    return b.kind === 'list' ? b.tokens.map((t) => (t.atom.kind === 'note' ? t.atom.value : NaN)) : [];
  };
  /** The contract's levels, its tiers, mapped from the ends into cells' five numbers (#506, the owner's rule): 0 the bar, 4 the step, 3 the eighth, 1 the tier below the bar, 2 the rest. */
  const fromTheEnds = (levels: readonly number[]) => {
    const step = Math.max(...levels);
    return levels.map((t) => (t === 0 ? 0 : t === step ? 4 : t === step - 1 ? 3 : Math.min(t, 2)));
  };

  it('is the version cells passes, version 1’s 47 groupings and every grouping with a 4 or a 6 and each name’s, lifted with its source named', () => {
    expect([meter.contract, meter.version, meter.stepsPerEighth, meter.sizes]).toEqual(['meter', 2, 2, [2, 3, 4, 6]]);
    expect(meter.lifted).toMatch(/^Lifted from yggi\/music-commons contracts\/meter\/vectors\.json @ [0-9a-f]{7,40}$/);
    expect(meter.vectors).toHaveLength(149);
  });

  it('every name the contract has is a signature cells groups by the same rule (an x/4 a beat a quarter, two eighths; an x/2 four)', () => {
    for (const [name, groups] of Object.entries(meter.names)) {
      const g = groupingOf(name);
      expect(g, name).not.toBeNull();
      expect(
        g!.groups.map((x) => (x * 8) / Math.min(8, g!.unit)),
        name,
      ).toEqual(groups);
    }
  });

  it('meter(signature) has the contract’s grades for every name, and its numbers are the contract’s tiers from the ends', () => {
    for (const [name, groups] of Object.entries(meter.names)) {
      const v = of(groups);
      const sub = subOf(groupingOf(name)!.unit);
      expect(meterLevels(name, sub), name).toBe(v.grades);
      expect(numbers(`"${name}", ${sub}`), name).toEqual(fromTheEnds(v.levels));
    }
  });

  it('every grouping of two groups or more, written as sizes of eighths, has the contract’s grades; a named one is its signature’s meter', () => {
    let written = 0;
    for (const v of meter.vectors) {
      const name = v.groups.join('+');
      // (one group is no grouping: "3" is a beat, not a bar of groups, and an error; the bar of one group is a signature, 3/8)
      if (v.groups.length < 2) {
        expect(parse(`&bar meter("${name}")`).diagnostics, name).not.toEqual([]);
        continue;
      }
      expect(meterLevels(name, 2), name).toBe(v.grades);
      expect(numbers(`"${name}", 2`), name).toEqual(fromTheEnds(v.levels));
      written++;
    }
    expect(written).toBe(meter.vectors.filter((v) => v.groups.length >= 2).length);
    // (a signature is a name for one grouping: 7/8 is 3+2+2, the same meter, its pulses and beats too)
    const meterOf = (sig: string) => compileSource(`&bar meter("${sig}", 2) step=60bpm`).cells.get('bar')!.meter;
    for (const [name, groups] of Object.entries(meter.names)) if (name.endsWith('/8') && groups.length > 1) expect(meterOf(groups.join('+')), name).toEqual(meterOf(name));
  });
});

describe('the swing contract (music-commons contracts/swing, version 1)', () => {
  const swing = contract<SwingVector>('swing');
  /** Where a named meter's 16ths play in its first bar, in steps from the downbeat: swung as written. */
  const played = (v: SwingVector) => {
    const levels = v.swing.map(({ level, share }) => `${level}:${share}`).join(',');
    const r = compileSource(`&bar meter("${v.name}") step=60bpm${levels && ` swing=${levels}`}\n&x step=16n 0\n&v s=sine loop=C4\n&out map=sample [&x * &v]`);
    expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const seconds = r.cells.get('bar')!.steps / r.clocks.get('bar')!.perSecond;
    return eventsBetween(plan(r, codeShifts(r)), 0, seconds - 1e-6).map((e) => (e.at / seconds) * v.onsets.length);
  };
  const meets = (v: SwingVector, at: readonly number[]) => at.length === v.onsets.length && at.every((x, s) => Math.abs(x - v.onsets[s]) < 1e-9);

  it('is the version cells passes, every named meter at each level alone and the readers’ path, lifted with its source named', () => {
    expect([swing.contract, swing.version]).toEqual(['swing', 1]);
    expect(swing.lifted).toMatch(/^Lifted from yggi\/music-commons contracts\/swing\/vectors\.json @ [0-9a-f]{7,40}$/);
    expect(swing.vectors).toHaveLength(131);
  });

  it('swing=<level>:<share> on meter(…) places every step within 1e-9 of the contract, for every vector: a group of three straight (decision 071)', () => {
    for (const v of swing.vectors) expect(meets(v, played(v)), `${v.name} ${JSON.stringify(v.swing)}`).toBe(true);
  });
});

interface PitchColourVector {
  readonly midi: number;
  readonly hue: number;
  readonly L: number;
  readonly C: number;
  readonly hex: string;
  readonly smoothL: number;
  readonly smoothC: number;
  readonly smoothHex: string;
}

describe('the pitch-colour contract (music-commons contracts/pitch-colour, version 2)', () => {
  const colours = contract<PitchColourVector>('pitch-colour');
  const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const near = (a: string, b: string) => channels(a).every((c, i) => Math.abs(c - channels(b)[i]!) <= 1);

  it('is the version cells passes, the 128 note numbers and the 36 quarter tones of the fourth octave, lifted with its source named', () => {
    expect([colours.contract, colours.version]).toEqual(['pitch-colour', 2]);
    expect(colours.lifted).toMatch(/^Lifted from yggi\/music-commons contracts\/pitch-colour\/vectors\.json @ [0-9a-f]{7,40}$/);
    expect(colours.vectors.length).toBe(164);
  });

  it('a pitch is its hue exactly, its L within 0.001, its C within 0.002 and each channel within 1 (pitchColour), stepped and smooth', () => {
    for (const v of colours.vectors) {
      const c = pitchColour(v.midi);
      expect(c.hue, `${v.midi}`).toBe(v.hue);
      expect(Math.abs(c.L - v.L), `${v.midi} L`).toBeLessThan(0.001);
      expect(Math.abs(c.C - v.C), `${v.midi} C`).toBeLessThan(0.002);
      expect(near(c.hex, v.hex), `${v.midi} ${c.hex} ${v.hex}`).toBe(true);
      const s = pitchColour(v.midi, true);
      expect(Math.abs(s.L - v.smoothL), `${v.midi} smooth L`).toBeLessThan(0.001);
      expect(Math.abs(s.C - v.smoothC), `${v.midi} smooth C`).toBeLessThan(0.002);
      expect(near(s.hex, v.smoothHex), `${v.midi} smooth ${s.hex} ${v.smoothHex}`).toBe(true);
    }
  });
});

interface SongVector {
  readonly kind: string;
  readonly name: string;
  readonly song: {
    readonly beats?: number;
    readonly laps?: number;
    readonly clips: Readonly<Record<string, { readonly restart?: string }>>;
    readonly scenes: Readonly<Record<string, { readonly bars: number; readonly play?: Readonly<Record<string, string>> }>>;
    readonly order: readonly (string | readonly [string, number])[];
  };
  readonly ticks: number;
  readonly events: readonly unknown[];
  /** [tick, entry, time, what each track plays: its clip and the ticks since its top], entry null where the song ends */
  readonly heard: readonly (readonly [number, number | null, number?, Readonly<Record<string, readonly [string, number]>>?])[];
}

describe('song (yggi/music-commons contracts/song): a song of scenes is a selector over sections', () => {
  const { vectors } = contract<SongVector>('song');
  const arranged = vectors.filter((v) => v.kind === 'heard' && /\((restart|resume|free)\)$/.test(v.name)); // (the others are what a player does meanwhile, which no text says)

  /** The song as cells writes it: a section for each clip on a track, its line a note a beat, each its own pitch, so what sounds says where in the clip it is. */
  const written = ({ song }: SongVector) => {
    const parts = [...new Set(Object.values(song.scenes).flatMap((s) => Object.entries(s.play ?? {}).map(([track, clip]) => `${track} ${clip}`)))].map((p) => p.split(' '));
    const steps = song.order.flatMap((e) => {
      const [scene, times] = typeof e === 'string' ? [e, 1] : e;
      const { bars, play = {} } = song.scenes[scene];
      const on = parts.flatMap(([track, clip], i) => (play[track] === clip ? [i] : []));
      return Array.from({ length: times }, () => `${on.length ? `[${on.join(',')}]` : '~'}@${bars}`);
    });
    const id = ([track, clip]: string[]) => `${track}${clip}`;
    const lines = Array.from({ length: 64 }, (_, i) => i).join(' ');
    return [
      `&bar meter("${song.beats ?? 4}/4") step=120bpm`,
      '&major scale(major)',
      `&sections step=4n ${parts.map((p) => `&${id(p)}Bar`).join(' ')}`,
      ...parts.map((p) => `&${id(p)}Bar restart=${song.clips[p[1]].restart ?? 'restart'}`),
      `&song over=&sections step=1m${song.laps ? ` laps=${song.laps}` : ''} ${steps.join(' ')}`,
      ...parts.flatMap((p) => [`&${id(p)} step=&${id(p)}Bar over=&major ${lines}`, `&${id(p)}v s=sine loop=C0`]),
      `&out map=sample [${parts.map((p) => `&${id(p)} * &${id(p)}v * .1`).join(', ')}]`,
    ].join('\n');
  };
  const MAJOR = [0, 2, 4, 5, 7, 9, 11];

  it.each(arranged.map((v) => [v.name, v] as const))('%s', (_, v) => {
    const r = compileSource(written(v));
    expect(r.diagnostics.map((d) => d.message)).toEqual([]);
    const beat = 0.5; // (120 bpm: a beat of 24 ticks is half a second)
    const events = eventsBetween(plan(r, codeShifts(r), r.off), 0, (v.ticks / 24) * beat - 0.01);
    const played = events.map((e) => {
      const semis = Math.round(12 * Math.log2(e.freq / noteFrequency('C0')!));
      return `${Math.round((e.at / beat) * 24)} ${e.voice} ${(Math.floor(semis / 12) * 7 + MAJOR.indexOf(semis % 12)) * 24}`;
    });
    const bar = (v.song.beats ?? 4) * 24;
    const expected = v.heard.flatMap(([tick, , , plays]) =>
      Object.entries(plays ?? {}).flatMap(([track, [clip, at]]) => Array.from({ length: bar / 24 }, (_, b) => `${tick + b * 24} ${track}${clip}v ${at + b * 24}`)),
    );
    expect(played.sort()).toEqual(expected.sort());
  });

  it('is the version cells passes, five songs under each restart, lifted with its source named', () => {
    const song = contract<SongVector>('song');
    expect([song.contract, song.version, arranged.length]).toEqual(['song', 1, 15]);
    expect(song.lifted).toMatch(/^Lifted from yggi\/music-commons contracts\/song\/vectors\.json @ [0-9a-f]{7,40}$/);
  });

  it('a note is let go where its scene ends or comes round, and sounds on into a scene that goes on with it', () => {
    const held = (restart: string) => {
      const r = compileSource(`&bar meter("4/4") step=120bpm
&major scale(major)
&sections step=4n &aBar
&aBar restart=${restart}
&song over=&sections step=1m laps=1 0 0 ~
&a step=&aBar over=&major 0@6 1 1
&v s=sine loop=C4
&out map=sample [&a * &v * .1]`);
      return eventsBetween(plan(r, codeShifts(r), r.off), 0, 6).map((e) => [e.at * 2, e.dur * 2]); // in beats
    };
    expect(held('restart')).toEqual([
      [0, 4],
      [4, 4],
    ]);
    expect(held('resume')).toEqual([
      [0, 6],
      [6, 1],
      [7, 1],
    ]);
  });
});
