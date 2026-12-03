import { describe, expect, it } from 'vitest';
import { cellsFromMidi } from './midiimport';
import { readMidi, writeMidi, type Smf } from './midifile';
import { pieceMidi } from './midiexport';
import { compileSource as compileAlone } from './compile';
import { codeShifts } from './program';
import { eventsBetween, plan } from './realize';
import { GM_KIT, gmDrumNote, kitNotes, noteOf } from './midi';
import { EXAMPLES } from './examples';
import { pieceMeta } from './parser';
import { writePiece } from './piecefile';
import { resolveSeed } from '../repository/library';
import { seedFragments } from '../repository/seed';

const INSTRUMENT_FRAGMENTS = seedFragments('instruments');

/** As Cell studio compiles an example: its `use` lines read the seed library (#196); a text with none compiles as it would without. */
const compileSource: typeof compileAlone = (text, env, options) => compileAlone(text, env, { resolve: resolveSeed, ...options });

/** A piece's notes as (key, start, length), in order: what a file must give back. */
function notesOf(source: string) {
  const result = compileSource(source);
  if (!result.ok) throw new Error(`doesn’t compile: ${JSON.stringify(result.diagnostics).slice(0, 300)}`);
  const p = plan(result, codeShifts(result), result.off);
  return eventsBetween(p, 0, Number.isFinite(p.end) ? p.end : 600)
    .map((e) => ({ key: e.freq > 0 ? noteOf(e.freq).note : -1, voice: e.voice, at: e.at, dur: e.dur }))
    .sort((a, b) => a.at - b.at || a.key - b.key);
}

const file = (tracks: Smf['tracks'], tempos: Smf['tempos'] = [{ tick: 0, micros: 500_000 }]): Smf => ({ format: 1, ppq: 96, tracks, tempos, meters: [] });
const notes = (channel: number, list: [number, number, number][]) => list.map(([key, tick, end]) => ({ channel, key, velocity: 100, tick, end }));

describe('a MIDI file as a piece', () => {
  it('lays notes on the coarsest grid they fall on, a chord where they start and end together', () => {
    const smf = file([
      {
        name: 'Lead Synth',
        notes: notes(1, [
          [60, 0, 48],
          [64, 48, 96],
          [67, 48, 96],
          [72, 144, 192],
        ]),
        bends: [],
        programs: [],
      },
    ]);
    const { source, perQuarter, lines } = cellsFromMidi(smf, 'test');
    expect(perQuarter).toBe(2);
    expect(lines).toBe(1);
    expect(source).toContain('&leadSynth step=pulse 0 [4,7] ~ 12');
    const heard = notesOf(source);
    expect(heard.map((n) => `${n.key}@${n.at.toFixed(3)}`)).toEqual(['60@0.000', '64@0.250', '67@0.250', '72@0.750']);
  });

  it('lays notes struck on eighths and seven sixteenths long on sixteenths, so each keeps its length (#980)', () => {
    const smf = file([
      {
        name: 'box',
        notes: notes(1, [
          [72, 0, 168],
          [76, 192, 360],
          [79, 384, 552],
        ]),
        bends: [],
        programs: [],
      },
    ]);
    const { source, perQuarter } = cellsFromMidi(smf, 'box');
    expect(perQuarter).toBe(4);
    expect(notesOf(source).map((n) => `${n.key} ${n.at.toFixed(3)} ${n.dur.toFixed(3)}`)).toEqual(['72 0.000 0.875', '76 1.000 0.875', '79 2.000 0.875']);
  });

  it('weighs a tempo map against its commonest step, whatever its sums do to the last digits (#980)', () => {
    // (432 steps at one tempo, then 496 at another: the 496 are the commonest, though their lengths drift in the sixth digit)
    const smf = file(
      [
        {
          name: 'lead',
          notes: notes(1, [
            [60, 0, 24],
            [62, 24, 24 * 928],
          ]),
          bends: [],
          programs: [],
        },
      ],
      [
        { tick: 0, micros: 555_943 },
        { tick: 24 * 432, micros: 833_910 },
      ],
    );
    const tempo = /&tempo scan\(([^)]*)\)/.exec(cellsFromMidi(smf, 'map').source)?.[1];
    expect(tempo).toBe('0.66667!432 1!496');
  });

  it('puts a note that overlaps another in a line of its own, and keeps both', () => {
    const smf = file([
      {
        name: 'piano',
        notes: notes(1, [
          [48, 0, 384],
          [60, 0, 96],
          [62, 96, 192],
          [64, 192, 288],
        ]),
        bends: [],
        programs: [],
      },
    ]);
    const { source, lines } = cellsFromMidi(smf, 'test');
    expect(lines).toBe(2);
    const heard = notesOf(source);
    expect(heard.map((n) => `${n.key}@${n.at.toFixed(2)}+${n.dur.toFixed(2)}`)).toEqual(['48@0.00+2.00', '60@0.00+0.50', '62@0.50+0.50', '64@1.00+0.50']);
  });

  it('follows the tempo map: a change of tempo is a change of weight in the meter', () => {
    const smf = file(
      [
        {
          notes: notes(1, [
            [60, 0, 96],
            [62, 96, 192],
            [64, 192, 288],
            [65, 288, 384],
          ]),
          bends: [],
          programs: [],
        },
      ],
      [
        { tick: 0, micros: 500_000 },
        { tick: 192, micros: 1_000_000 },
      ],
    );
    const heard = notesOf(cellsFromMidi(smf, 'test').source);
    expect(heard.map((n) => n.at.toFixed(3))).toEqual(['0.000', '0.500', '1.000', '2.000']);
  });

  it('writes the file’s meter where it has one: its signature, its rate, its lines tapping the grid; the same notes (#760)', () => {
    const line = notes(1, [
      [60, 0, 48],
      [62, 48, 96],
      [64, 96, 192],
      [65, 192, 288],
      [67, 288, 336],
      [69, 336, 384],
      [71, 384, 480],
      [72, 480, 576],
    ]);
    const plain = file([{ notes: line, bends: [], programs: [] }]);
    const metered: Smf = { ...plain, meters: [{ tick: 0, num: 3, den: 4 }] };
    const source = cellsFromMidi(metered, 'test').source;
    expect(source).toMatch(/^&bar meter\("3\/4"\) step=free\(120bpm, 72\.\.180\) laps=2$/m);
    expect(source).toMatch(/ step=8n /);
    expect(notesOf(source)).toEqual(notesOf(cellsFromMidi(plain, 'test').source));
  });

  it('writes a tempo map that leans each pair of eighths alike as swing=, the same notes (#760)', () => {
    const line = notes(
      1,
      Array.from({ length: 16 }, (_, i): [number, number, number] => [60 + (i % 5), i * 48, i * 48 + 48]),
    );
    // (each eighth's tempo long then short, as cells exports a swing, #558: the pair leans 3:2)
    const tempos = Array.from({ length: 16 }, (_, i) => ({ tick: i * 48, micros: i % 2 ? 400_000 : 600_000 }));
    const swung: Smf = { ...file([{ notes: line, bends: [], programs: [] }], tempos), meters: [{ tick: 0, num: 4, den: 4 }] };
    const source = cellsFromMidi(swung, 'test').source;
    expect(source).toMatch(/^&bar meter\("4\/4"\) step=free\(120bpm, 72\.\.180\) swing=8n:\.6 laps=2$/m);
    expect(
      notesOf(source)
        .map((n) => n.at.toFixed(3))
        .slice(0, 4),
    ).toEqual(['0.000', '0.300', '0.500', '0.800']);
  });

  it('writes no card: the title, tags and description go in the frontmatter, and the text compiles with no diagnostic', () => {
    const smf = file(
      [
        {
          name: 'lead',
          notes: notes(1, [
            [60, 0, 24],
            [62, 24, 48],
          ]),
          bends: [],
          programs: [],
        },
      ],
      [{ tick: 0, micros: 500_000 }],
    );
    const made = cellsFromMidi(smf, 'A "tune"', { credit: ['From a file.'], story: true });
    expect(made.source).not.toMatch(/title=|tags=|label=|about=|&piece/);
    expect(made.source.startsWith('# From a file.\n')).toBe(true);
    expect(made.frontmatter).toEqual({ title: 'A "tune"', tags: ['midi'], description: expect.stringMatching(/^Opened from a MIDI file: 2 notes in 1 line/) });
    expect(compileSource(made.source).diagnostics).toEqual([]);
    for (const frame of made.story!) expect(compileSource(frame.source).diagnostics).toEqual([]);
    // (written as a file, it reads back as the same card)
    const file_ = writePiece({ frontmatter: made.frontmatter, text: made.source.trimEnd(), prose: '' });
    expect(pieceMeta(file_)).toMatchObject({
      title: 'A "tune"',
      tags: ['midi'],
      description: made.frontmatter.description!.toString().replace(/^Opened from a MIDI file: /, 'Opened from a MIDI file: '),
    });
  });

  it('writes channel 10 as drum voices by their General MIDI names', () => {
    const smf = file([
      {
        name: 'drums',
        notes: notes(10, [
          [36, 0, 24],
          [42, 0, 24],
          [38, 48, 72],
          [99, 96, 120],
        ]),
        bends: [],
        programs: [],
      },
    ]);
    const { source, dropped } = cellsFromMidi(smf, 'test');
    expect(dropped).toBe(1);
    expect(source).toContain('[&bd,&hh]');
    expect(notesOf(source).map((n) => `${n.voice}@${n.at.toFixed(2)}`)).toEqual(['bd@0.00', 'hh@0.00', 'sd@0.25']);
  });

  it('writes General MIDI’s claves (75) as a clave of its own, which MIDI out sends as 75 again (#140)', () => {
    const smf = file([
      {
        name: 'drums',
        notes: notes(10, [
          [75, 0, 12],
          [37, 24, 36],
        ]),
        bends: [],
        programs: [],
      },
    ]);
    const { source, dropped } = cellsFromMidi(smf, 'test');
    expect(dropped).toBe(0);
    expect(source).toContain('&claves note=75 s=sine loop=D7');
    expect(notesOf(source).map((n) => `${n.voice}@${n.at.toFixed(3)}`)).toEqual(['claves@0.000', 'rim@0.125']);
    const r = compileSource(source);
    const back = readMidi(writeMidi(pieceMidi(r, codeShifts(r)).smf));
    expect(back.tracks.flatMap((t) => t.notes.map((n) => `${n.channel}:${n.key}`))).toEqual(['10:75', '10:37']);
  });

  it('writes every one of General MIDI’s 47 drum notes as a voice of its own, under its kit name with the seed General MIDI kit’s sound, and MIDI out sends each back as itself (#178)', () => {
    const smf = file([
      {
        name: 'drums',
        notes: notes(
          10,
          GM_KIT.map((d, i) => [d.note, 24 * i, 24 * i + 12]),
        ),
        bends: [],
        programs: [],
      },
    ]);
    const { source, dropped } = cellsFromMidi(smf, 'test');
    expect(dropped).toBe(0);
    // (each voice it writes is the kit's line for that note, word for word)
    const kit = new Map(
      INSTRUMENT_FRAGMENTS.find((f) => f.id === 'gm_kit')!
        .text.split('\n')
        // (its declaration aside, decision 089: where the kit is found, no line of it)
        .filter((l) => !l.startsWith('* from'))
        .map((l) => [gmDrumNote(/^&(\w+)/.exec(l)![1]!), l.replace(/^&\w+ /, '')]),
    );
    const voices = [...source.matchAll(/^&(\w+) (note=\d+ s=.*)$/gm)].map(([, name, sound]) => [name!, sound!] as const);
    expect(voices.filter(([name, sound]) => kit.get(gmDrumNote(name)) !== sound)).toEqual([]);
    // (each note its own voice, under its kit name, which MIDI out sends back as that note: 47 of 47)
    expect(voices.map(([name]) => name).sort()).toEqual(GM_KIT.map((d) => d.name).sort());
    const r = compileSource(source);
    const back = readMidi(writeMidi(pieceMidi(r, codeShifts(r)).smf)).tracks.flatMap((t) => t.notes.map((n) => n.key));
    expect(back).toEqual(GM_KIT.map((d) => d.note));
  });

  it('keeps the kit’s names for the drums: a track named as one is renamed, and the piece compiles (#178)', () => {
    const smf = file([
      { name: 'cb', notes: notes(1, [[60, 0, 24]]), bends: [], programs: [] },
      { name: 'drums', notes: notes(10, [[56, 24, 36]]), bends: [], programs: [] },
    ]);
    const { source, dropped } = cellsFromMidi(smf, 'test');
    expect(dropped).toBe(0);
    expect(compileSource(source).diagnostics).toEqual([]);
    expect(source).toMatch(/^&cb2 step=pulse /m);
    expect(source).toContain('&cb note=56 s=square loop=G5 lpf=2500');
    expect(notesOf(source).map((n) => `${n.voice}:${n.key}`)).toEqual(['cbVoice:60', 'cb:79']);
  });

  it('brings back an app-saved kit’s General MIDI members with the kit’s sounds, at their pitches (#178)', () => {
    const keys = kitNotes(['cb', 'sh', 'lowconga'], gmDrumNote);
    const smf = file([
      {
        name: 'cb(G5) sh lowconga(G3)',
        notes: notes(10, [
          [keys.get('cb')!, 0, 12],
          [keys.get('sh')!, 24, 36],
          [keys.get('lowconga')!, 48, 60],
        ]),
        bends: [],
        programs: [],
      },
    ]);
    const { source, dropped } = cellsFromMidi(smf, 'test');
    expect(dropped).toBe(0);
    expect(source).toContain('&cb note=56 s=square loop=G5 lpf=2500 env=&(map=adsr 0 .1 0 .03)');
    expect(source).toContain('&sh note=70 s=white hpf=4000 env=&(map=adsr 0 .04 0 .03)');
    expect(source).toContain('&lowconga note=64 s=sine loop=G3 pitch=0..5 * &(map=adsr 0 .03 0 0) env=&(map=adsr 0 .25 0 .05)');
  });

  it('brings back the drums of a file the app saved as the piece’s own, at their pitches (#334)', () => {
    const src =
      '&beat scan(1 1 1 1) step=120bpm\n&dundun oneshot=1 s=sine loop=C2 env=&(map=adsr 0 .25 0 .1)\n&bd note=36 s=sine loop=G1\n&shekere s=white hpf=6000\n' +
      '&ting s=square loop=527.4\n&drums step=pulse [&dundun,&shekere] &shekere &bd &ting\n&out map=sample [&drums]';
    const r = compileSource(src);
    const smf = readMidi(writeMidi(pieceMidi(r, codeShifts(r)).smf));
    expect(smf.tracks.map((t) => t.name)).toEqual(['bd(G1) dundun(C2) shekere ting(527.4)']);
    const { source, dropped } = cellsFromMidi(smf, 'test');
    expect(dropped).toBe(0);
    // (each member with the note it came back on, so MIDI out sends it again: a name gives none, decision 075)
    expect(source).toContain('&dundun note=37 s=sine loop=C2');
    expect(source).toContain('&bd note=36 s=sine loop=G1');
    const keys = (s: string) => notesOf(s).map((n) => `${n.voice}:${n.key}@${n.at.toFixed(2)}`);
    expect(keys(source)).toEqual(keys(src).slice(0, 5));
    // (another program's drum track, named otherwise: General MIDI's drums, as before)
    const other = cellsFromMidi({ ...smf, tracks: smf.tracks.map((t) => ({ ...t, name: 'Drums' })) }, 'test');
    expect(other.source).not.toContain('&dundun');
  });

  it('moves the notes of a file played in onto sixteenths, and says how many', () => {
    const smf = file([
      {
        notes: notes(1, [
          [60, 0, 20],
          [62, 29, 45],
          [64, 53, 70],
          [65, 77, 90],
        ]),
        bends: [],
        programs: [],
      },
    ]);
    const { perQuarter, moved } = cellsFromMidi(smf, 'test');
    expect(perQuarter).toBe(4);
    expect(moved).toBe(3);
  });

  it('BWV 847, saved as MIDI and opened again: every note, at its time and key', () => {
    const original = notesOf(EXAMPLES.bwv847.source);
    const result = compileSource(EXAMPLES.bwv847.source);
    const smf = readMidi(writeMidi(pieceMidi(result, codeShifts(result)).smf));
    const { source, notes: count, perQuarter } = cellsFromMidi(smf, 'BWV 847');
    expect(count).toBe(1765);
    expect(perQuarter).toBe(4);
    const back = notesOf(source);
    expect(back.map((n) => n.key)).toEqual(original.map((n) => n.key));
    const worst = (k: 'at' | 'dur') => back.reduce((m, n, i) => Math.max(m, Math.abs(n[k] - original[i][k])), 0);
    expect(worst('at')).toBeLessThan(0.01);
    expect(worst('dur')).toBeLessThan(0.01);
  });
});

describe('a long rest (a voice that enters late in a long piece)', () => {
  it('is written in holds the parser takes, and plays', () => {
    const smf: Smf = {
      format: 1,
      ppq: 4,
      tracks: [
        { name: 'early', notes: [{ channel: 1, key: 60, velocity: 90, tick: 0, end: 4 }], bends: [], programs: [] },
        { name: 'late', notes: [{ channel: 1, key: 67, velocity: 90, tick: 4999, end: 5000 }], bends: [], programs: [] },
      ],
      tempos: [],
      meters: [],
    };
    const made = cellsFromMidi(smf, 'late');
    expect(made.source).toMatch(/&late step=pulse ~@4096 ~@903 7/);
    expect(compileSource(made.source).ok).toBe(true);
  });
});

describe('a glide’s run through MIDI and back (#334)', () => {
  it('reads a legato line (each note held into the next by one slide) as a run on a gliding voice, the same notes', () => {
    for (const [key, glide] of [
      ['stereo', 0.12],
      ['bossa', 0.08],
    ] as const) {
      const r = compileSource(EXAMPLES[key]!.source);
      const smf = readMidi(writeMidi(pieceMidi(r, codeShifts(r)).smf));
      const made = cellsFromMidi(smf, key);
      expect(made.source, key).toContain(` glide=${glide} `);
      const p = plan(compileSource(made.source), codeShifts(compileSource(made.source)));
      const seconds = p.end;
      const notes = (source: string) =>
        notesOf(source)
          .filter((n) => n.at < seconds - 1e-6)
          .map((n) => `${n.key} ${n.at.toFixed(2)}`);
      expect(notes(made.source), key).toEqual(notes(EXAMPLES[key]!.source));
    }
  });
  it('reads no glide into lines that share a channel and overlap by chance: a tied note that doesn’t hold into the next is no run (#980)', () => {
    // (two overlaps of one length, as a run's, but a note that meets the next without overlapping it)
    const notes = [
      [0, 100, 60],
      [100, 300, 62],
      [200, 300, 67],
      [300, 400, 64],
      [400, 600, 65],
      [500, 700, 69],
    ].map(([tick, end, key]) => ({ channel: 1, key: key!, velocity: 90, tick: tick!, end: end! }));
    const made = cellsFromMidi({ format: 1, ppq: 100, tracks: [{ name: 'lead', notes, bends: [], programs: [] }], tempos: [], meters: [] }, 'shared');
    expect(made.source).not.toContain('glide=');
  });
  it('leaves a line whose overlaps differ (played in) as it is', () => {
    const notes = [
      [0, 110, 60],
      [100, 230, 62],
      [200, 300, 64],
    ].map(([tick, end, key]) => ({ channel: 1, key: key!, velocity: 90, tick: tick!, end: end! }));
    const made = cellsFromMidi({ format: 1, ppq: 100, tracks: [{ name: 'lead', notes, bends: [], programs: [] }], tempos: [], meters: [] }, 'played');
    expect(made.source).not.toContain('glide=');
  });
});
