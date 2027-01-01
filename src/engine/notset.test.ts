// A rest in a line a sound parameter reads sets nothing there (decision 143's ruling, #1252): the voice's own value, as a
// lock that is off. Every parameter a cell may move, each with a line `1 ~ .5 ~`: its notes at the rests play as the
// voice with the parameter unwritten (the renderer: the same samples, bit for bit), a MIDI controller sends nothing
// there, and the notes on the line's steps still read it.
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { codeShifts, type CompileResult } from './program';
import { eventsBetween, plan } from './realize';
import { VOICE_PARAMS } from './attributes';
import { pieceAudio } from './audioexport';
import { channelTable } from './midi';
import { midiControls } from './midicontrols';

const lines = (...xs: string[]) => xs.join('\n');
const compiled = (text: string): CompileResult => {
  const r = compileSource(text);
  expect(r.diagnostics.filter((d) => d.severity === 'error').map((d) => d.message)).toEqual([]);
  return r;
};
/** A voice moved by a line that rests on its second and fourth steps, `voice` its line; `notes` what it plays. */
const piece = (voice: string, notes = '0 2 4 5') => lines('&cut step=4 1 ~ .5 ~', voice, `&t step=4 ${notes}`, '&out map=sample [&t * &v]');

/** Every parameter a cell may move on a voice: those a voice line `k=0..1 * &cut` compiles with. */
const MOVING = [...VOICE_PARAMS].filter((k) => !compileSource(piece(`&v s=saw loop=C4 ${k}=0..1 * &cut`)).diagnostics.some((d) => d.severity === 'error'));

describe('the parameters a cell may move', () => {
  it('are what a voice does to its sound (decision 151), a recording’s ends, its place, and the 120 MIDI controllers', () => {
    expect(MOVING.filter((k) => !/^cc\d+$/.test(k)).sort()).toEqual(
      `begin bpf bpq compressor compressorAttack compressorKnee compressorRatio compressorRelease crush delay delayfeedback delaytime distort
      end hard high highf hpf hpq index low lowf lpf lpq mid midf midq pan ring room`.split(/\s+/),
    );
    expect(MOVING.filter((k) => /^cc\d+$/.test(k))).toHaveLength(120);
  });
});

it('a gain= at a rest is the voice’s own, 1, and a glide= at one none (decision 151)', () => {
  const at = (v: string) => eventsBetween(plan(compiled(piece(`&v s=saw loop=C4 ${v}`)), codeShifts(compiled(piece(`&v s=saw loop=C4 ${v}`)))), 0, 1, true);
  expect(at('gain=0...5 * &cut').map((e) => e.levels[0]!.level)).toEqual([0.5, 1, 0.25, 1]);
  // (one run, slid into where the line says so alone: the second and the fourth note strike anew, the fourth slid from by the next lap’s first)
  expect(at('glide=0...1 * &cut').map((e) => e.legato?.notes.length ?? 1)).toEqual([1, 2, 2]);
});

describe.each(MOVING.filter((k) => !/^cc\d+$/.test(k) && k !== 'pan'))('%s=lo..hi * &cut, the line resting', (k) => {
  const at = (r: CompileResult) => eventsBetween(plan(r, codeShifts(r)), 0, 1, true);
  it('a note at a rest holds the parameter not set (NaN), a note on a step its value', () => {
    const notes = at(compiled(piece(`&v s=saw loop=C4 ${k}=0..1 * &cut`)));
    const first = (i: number) => {
      const t = notes[i]!.params?.[k];
      return t?.kind === 'points' ? t.points[0]!.value : undefined;
    };
    expect([first(0), first(1), first(2), first(3)]).toEqual([1, NaN, 0.5, NaN]);
  });
});

describe('the renderer plays a note at a rest as the voice with the parameter unwritten, sample for sample', () => {
  const samples = (text: string) => {
    const r = compiled(text);
    const a = pieceAudio(r, codeShifts(r), { seconds: 2 });
    return a.mix.map((c) => [...new Uint32Array(c.buffer, c.byteOffset, c.length)].join(','));
  };
  // (each written as the voice would write it: the filters at their range, under each model; the sends, pan and FM)
  const VOICES: readonly (readonly [string, string, string])[] = [
    ['lpf', '&v s=saw loop=C4 lpf=200..2000 * &cut', '&v s=saw loop=C4'],
    ['lpf, 24db', '&v s=saw loop=C4 ftype=24db lpf=200..2000 * &cut', '&v s=saw loop=C4 ftype=24db'],
    ['lpf, a ladder', '&v s=saw loop=C4 ftype=ladder lpf=200..2000 * &cut', '&v s=saw loop=C4 ftype=ladder'],
    ['hpf', '&v s=saw loop=C4 hpf=200..2000 * &cut', '&v s=saw loop=C4'],
    ['bpf', '&v s=saw loop=C4 bpf=200..2000 * &cut', '&v s=saw loop=C4'],
    ['lpq beside a written lpf', '&v s=saw loop=C4 lpf=800 lpq=0..20 * &cut', '&v s=saw loop=C4 lpf=800'],
    ['room', '&v s=saw loop=C4 room=0..1 * &cut', '&v s=saw loop=C4'],
    ['delay', '&v s=saw loop=C4 delay=0..1 * &cut', '&v s=saw loop=C4'],
    ['pan', '&v s=saw loop=C4 pan=0..1 * &cut', '&v s=saw loop=C4'],
  ];
  it.each(VOICES)('%s', (_, moved, own) => {
    // (the notes only at the rests, and the line moving it written either way, so the texts differ in the parameter alone)
    expect(samples(piece(moved, '~ 2 ~ 5'))).toEqual(samples(piece(own, '~ 2 ~ 5')));
  });
  it('and a note on a step reads the line: the same text otherwise plays otherwise', () => {
    expect(samples(piece('&v s=saw loop=C4 lpf=200..2000 * &cut', '0 ~ 4 ~'))).not.toEqual(samples(piece('&v s=saw loop=C4', '0 ~ 4 ~')));
  });
});

describe('a MIDI controller sends nothing where its line rests: the lock is off', () => {
  const sent = (cc: string) => {
    const text = lines(
      '&bar meter("4/4") step=&tempo',
      '&tempo step=120bpm',
      '&cut step=4n 1 ~ .5 ~',
      `&lead loop=220 ${cc}`,
      '&tune step=4n 0 2 4 5',
      '&synth map=midi [&tune * &lead]',
    );
    const r = compiled(text);
    return midiControls(plan(r, codeShifts(r), r.off), channelTable(r), 0, 2).flatMap((m) => (m.kind === 'control' ? [`${m.at.toFixed(3)} cc${m.controller} ${m.value}`] : []));
  };
  it.each(MOVING.filter((k) => /^cc\d+$/.test(k)))('%s', (cc) => {
    const n = cc.slice(2);
    // (each step a quarter, half a second at 120 bpm: 1 at 0 s, .5 at 1 s, nothing at the rests at .5 and 1.5 s)
    expect(sent(`${cc}=0..1 * &cut`)).toEqual([`0.000 cc${n} 127`, `1.000 cc${n} 64`]);
  });
});

describe('a line’s legato= and pan= resting', () => {
  const played = (text: string) => {
    const r = compiled(text);
    return eventsBetween(plan(r, codeShifts(r)), 0, 1).map((e) => `${e.at.toFixed(3)}+${e.dur.toFixed(3)} ${e.gains.map((g) => g.toFixed(3)).join('/')}`);
  };
  it('legato=&gate: a note at a rest sounds the line’s own share, whole, as with no legato=', () => {
    const moved = played(lines('&gate step=4 .5 ~ .25 ~', '&t step=4 legato=&gate 0 2 4 5', '&v s=saw loop=C4', '&out map=sample [&t * &v]'));
    const own = played(lines('&t step=4 0 2 4 5', '&v s=saw loop=C4', '&out map=sample [&t * &v]'));
    expect([moved[1], moved[3]]).toEqual([own[1], own[3]]);
    expect(moved[0]).not.toEqual(own[0]);
  });
  it('pan=&p on the line: a note at a rest where its voice puts it', () => {
    const moved = played(lines('&p step=4 0 ~ 1 ~', '&t step=4 pan=&p 0 2 4 5', '&v s=saw loop=C4', '&out map=sample [&t * &v]'));
    const own = played(lines('&t step=4 0 2 4 5', '&v s=saw loop=C4', '&out map=sample [&t * &v]'));
    expect([moved[1], moved[3]]).toEqual([own[1], own[3]]);
    expect(moved[0]).not.toEqual(own[0]);
  });
});
