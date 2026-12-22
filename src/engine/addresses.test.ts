// The controls a frontend binds (#1077): an address that an edit elsewhere moves not, and a knob's scale as Cell studio's.
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { controlAt, controlPosition, controlsOf, controlValue } from './addresses';
import { setFree } from './edit';
import { EXAMPLES } from './examples';
import { resolveSeed } from '../repository/library';

const TEXT = [
  '&bar step=free(90bpm, 60..180)',
  '&v s=saw loop=A2 lpf=free(800, 200..5000) hpf=free(40, 20..400) lpq=free(4, 1..12) delay=free(.2, 0..1)',
  '&w s=sine loop=free(220hz, 55..880) pan=free(0, -1..1)',
  '&c free(2, 0..3, "a b c d")',
  '&n step=free(4, 1..16) 0 2 free(3, 0..7) free(1, 0..7) 5',
  '&out map=sample [&n * &v, &n * &w]',
].join('\n');

// (Cell studio's freeAt at .1, .37, .5 and .93, and its freePosition at 30 % of the range, for each: yggi/cell-studio
// src/ui/free.ts @ 49713f7, run on these free()s)
const STUDIO: Record<string, [number[], number]> = {
  'bar/step': [[72, 104, 120, 172], 0.3],
  'v/param:lpf': [[276, 658, 1000, 3991], 0.6536860285240618],
  'v/param:hpf': [[27, 61, 89, 324], 0.6349390909156086],
  'v/param:lpq': [[2.1, 5.07, 6.5, 11.23], 0.3],
  'v/param:delay': [[0.1, 0.37, 0.5, 0.93], 0.3],
  'w/loop': [[73, 153, 220, 725], 0.6148579046593243],
  'w/param:pan': [[-0.8, -0.26, 0, 0.86], 0.3],
  'c/param:value': [[0, 1, 2, 3], 0.375],
  'n/step': [[1.3, 2.8, 4, 13.15], 0.6148579046593243],
  'n/param:value': [[0.7, 2.59, 3.5, 6.51], 0.3],
};

describe('controls and their addresses (#1077)', () => {
  it('names each free() by its cell and what it sets, a second of the same with #1', () => {
    const r = compileSource(TEXT);
    const cs = controlsOf(r, TEXT);
    expect(cs.map((c) => c.address)).toEqual([...Object.keys(STUDIO).slice(0, 9), 'n/param:value', 'n/param:value#1']);
    expect(cs.map((c) => c.index)).toEqual(cs.map((_, i) => i));
    expect(controlAt(cs, 'v/param:lpf')).toMatchObject({ cell: 'v', key: 'lpf', label: 'lpf', value: 800, lo: 200, hi: 5000, scale: 'log', played: true, written: true });
    expect(controlAt(cs, 'bar/step')).toMatchObject({ label: 'tempo', key: 'bpm', unit: 'bpm', scale: 'linear', step: 1 });
    expect(controlAt(cs, 'c/param:value')).toMatchObject({ scale: 'choice', choices: ['a', 'b', 'c', 'd'], steps: 3 });
  });

  it('runs a knob over each as Cell studio’s slider does, to 1e-9', () => {
    const r = compileSource(TEXT);
    for (const c of controlsOf(r, TEXT)) {
      const want = STUDIO[c.address];
      if (!want) continue;
      [0.1, 0.37, 0.5, 0.93].forEach((t, i) => expect(Math.abs(controlValue(c, t) - want[0][i]!), `${c.address} at ${t}`).toBeLessThan(1e-9));
      expect(Math.abs(controlPosition(c, c.lo + (c.hi - c.lo) * 0.3) - want[1]), c.address).toBeLessThan(1e-9);
      expect([controlValue(c, 0), controlValue(c, 1)]).toEqual([c.lo, c.hi]);
    }
  });

  it('moves no address when a line is written above, in every example; every place in reading order moves with a free() there', () => {
    let moved = 0;
    let seen = 0;
    for (const [key, ex] of Object.entries(EXAMPLES as Record<string, { source: string }>)) {
      const r = compileSource(ex.source, undefined, { resolve: resolveSeed });
      if (!r.ok) continue;
      const before = controlsOf(r, ex.source);
      for (const line of ['// a line above', '&added free(3, 0..10)']) {
        const text = `${line}\n${ex.source}`;
        const after = controlsOf(compileSource(text, undefined, { resolve: resolveSeed }), text);
        for (const c of before) {
          const there = controlAt(after, c.address);
          if (!there || there.value !== c.value || there.lo !== c.lo || there.hi !== c.hi || there.spec.key !== c.spec.key) moved++;
          seen++;
        }
        expect(after.length, key).toBe(before.length + (line.startsWith('&') ? 1 : 0));
      }
    }
    expect(seen).toBeGreaterThan(100);
    expect(moved).toBe(0);
  });

  it('says a free() written in a fragment the piece uses isn’t the piece’s own to hold', () => {
    const synth = '&synth from (&cutoff)\n&synth s=saw loop=C3 lpf=70..4800 * &cutoff lpq=free(4, 1..12)\n&cutoff .5';
    const text = '&k free(.3, 0..1)\n&bass loop=C4 from my_synth(cutoff=&k)\n&n step=4 0 3\n&out map=sample [&n * &bass]';
    const r = compileSource(text, undefined, { resolve: (id) => (id === 'my_synth' ? synth : null) });
    expect(controlsOf(r, text).map((c) => [c.address, c.written])).toEqual([
      ['k/param:value', true],
      ['bass/param:lpq', false],
    ]);
  });

  // (#1282: every place whose control said only `choice` or `voicing`)
  it('says exactly what each control sets, its address as it was', () => {
    const text = [
      '&bar meter(free(2, 0..3, "2/4 3/4 4/4 6/8")) step=120bpm',
      '&in step=1m [0,4,7] [-3,0,4]',
      '&key scale(dorian, C)',
      '&shape [0,2,4,6]',
      '&arp over=&in gaps=free(1, 0..1, "latch gaps") step=16n figure(free(0, 0..4, "up down updown played pick"), free(2, 1..4))',
      '&chord over=&key on=&in step=&in tie=free(1, 0..1) lead=free(1, 0..1) each=free(0, 0..1, "lowest each") spread(drop(invert(&shape, free(0, -3..3)), free(0, 0..2)), free(0, 0..2))',
      '&lead loop=C4',
      '&locked over=&key snap=free(0, 0..3, "nearest down up off") [&arp * &lead * .5, &chord * &lead * .5]',
      '&out map=midi &locked',
    ].join('\n');
    const r = compileSource(text);
    expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const controls = controlsOf(r, text);
    expect(Object.fromEntries(controls.map((c) => [c.address, c.key]))).toEqual({
      'bar/choice': 'meter',
      'arp/choice': 'gaps',
      'arp/choice#1': 'figure',
      'arp/param:laps': 'laps',
      'chord/choice': 'tie',
      'chord/choice#1': 'lead',
      'chord/choice#2': 'each',
      'chord/param:voicing': 'invert',
      'chord/param:voicing#1': 'drop',
      'chord/param:voicing#2': 'spread',
      'locked/choice': 'snap',
    });
    expect(controls.every((c) => c.label === c.key)).toBe(true);
  });

  it('shows a control by the name its text gives it, kept as its value is written back (decision 147)', () => {
    const lines: [string, string, string, string][] = [
      ['&bar meter("4/4") step=free(andante, label="pace")', 'bar/step', 'pace', 'free(76bpm, 76..108, label="pace")'],
      ['&bar step=free(2, 1.5..2.5, unit=bpm, label="pace")', 'bar/step', 'pace', 'free(90bpm, 90..150, label="pace")'],
      ['&key scale(dorian, free(D, label="root"))', 'key/tonic', 'root', 'free(C, label="root")'],
      ['&v s=saw loop=C3 lpf=free(800, 200..5000, label="tone, dark")', 'v/param:lpf', 'tone, dark', 'free(200, 200..5000, label="tone, dark")'],
      ['&c free(2, 0..3, "a b c d", label="which")', 'c/param:value', 'which', 'free(0, 0..3, "a b c d", label="which")'],
    ];
    for (const [text, address, label, low] of lines) {
      const [control] = controlsOf(compileSource(text), text);
      expect([control!.address, control!.label], text).toEqual([address, label]);
      expect(setFree(text, control!.spec, control!.lo), text).toContain(low);
    }
    const said = (text: string) =>
      compileSource(text)
        .diagnostics.map((d) => d.message)
        .join('; ');
    expect(said('&c free(2, 0..3, label=which)')).toMatch(/in quotes/);
    expect(said('&c free(2, 0..3, label="")')).toMatch(/in quotes/);
    expect(said('&c free(2, 0..3, label="which (one)")')).toMatch(/no parentheses/);
  });
});
