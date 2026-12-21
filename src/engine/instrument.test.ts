// The instrument interface (decision 123, #1076): an instrument's reference, range and panel, read; a piece's knobs by
// address, turned live without a free(), and kept into the `from` line's arguments.
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { codeShifts } from './program';
import { eventsBetween, plan } from './realize';
import { createRenderer } from './render';
import { instrumentOf, knobsOf, withKnobs } from './instrument';
import { LIBRARY, resolveSeed } from '../repository/library';
import { EXAMPLES } from './examples';
import { soundsIdentical } from './sameness';
import { seedFragments } from '../repository/seed';
import { NOT_HEARD } from './attributes';
import { readFrom } from './parser/use';
import { splitComment } from './edit';
import { controlsOf } from './addresses';
import { withHeld } from './held';

const RATE = 48000;
const SYNTH = [
  '&synth from (&cutoff, &res, &air, &shape)',
  '&synth s=saw loop=C3 range=C2..C5 lpf=70..4800 * &cutoff lpq=1..12 * &res room=0..1 * &air env=&(map=adsr .005 .15 .5 .05)',
  '&cutoff .5',
  '&res .3',
  '&air 0',
  '&shape 2',
].join('\n');
const resolve = (id: string) => (id === 'synth' ? SYNTH : null);
const PIECE = (args = '(cutoff=.42)') => `&bass loop=C2 from synth${args}\n&lead from synth\n&n step=4 0 3 5 7\n&out map=sample postgain=1 [&n * &bass, &n * &lead * .5]`;

const render = (text: string, seconds: number, turns: [string, number, number][] = [], sizes: number[] = [seconds * RATE]) => {
  const r = compileSource(text, undefined, { resolve });
  expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  const rr = createRenderer(r, codeShifts(r));
  rr.add(eventsBetween(plan(r, codeShifts(r), r.off), 0, seconds, true, {}));
  for (const [cell, value, at] of turns) expect(rr.knob(cell, value, at), cell).toBe(true);
  const out = new Float32Array(seconds * RATE);
  for (let at = 0, i = 0; at < out.length; i++) {
    const n = Math.min(out.length - at, sizes[i % sizes.length]!);
    out.set(rr.render(n).mix[0], at);
    at += n;
  }
  return { out, rr, r };
};
const bits = (c: Float32Array) => [...new Uint32Array(c.buffer, c.byteOffset, c.length)].join(',');
const apart = (a: Float32Array, b: Float32Array) => {
  let worst = 0;
  let peak = 0;
  for (let i = 0; i < a.length; i++) {
    worst = Math.max(worst, Math.abs(a[i]! - b[i]!));
    peak = Math.max(peak, Math.abs(a[i]!), Math.abs(b[i]!));
  }
  return worst === 0 ? -Infinity : 20 * Math.log10(worst / peak);
};

describe('the instrument interface (decision 123)', () => {
  it('reads an instrument’s reference, its range and its panel, each knob live or why not', () => {
    const i = instrumentOf(SYNTH);
    expect(i.heads).toEqual(['synth']);
    expect(i.references).toEqual([{ voice: 'synth', hz: expect.closeTo(130.81, 2), midi: 48, cents: expect.closeTo(0, 1), note: 'C3' }]);
    expect(i.range).toEqual({ lo: 36, hi: 72 });
    expect(i.panel.map((k) => [k.name, k.value, k.live])).toEqual([
      ['cutoff', 0.5, true],
      ['res', 0.3, true],
      ['air', 0, true],
      ['shape', 2, false],
    ]);
    expect(i.problems).toEqual([]);
    expect(instrumentOf(SYNTH.replace('range=C2..C5', 'range=C5..C2')).problems).toEqual(["&synth's range=C5..C2 is not two notes, low to high (range=E1..G3)"]);
  });

  it('reads every instrument of the seed library', () => {
    const instruments = LIBRARY.filter((f) => f.association.some((p) => p.facet === 'instrument'));
    expect(instruments.length).toBeGreaterThanOrEqual(29);
    for (const f of instruments) {
      const i = instrumentOf(f.text);
      // (a patch's pitch is its part's: decision 131; its engine is in the library)
      if (i.engine)
        expect(
          LIBRARY.some((g) => g.id === i.engine),
          f.id,
        ).toBe(true);
      else expect(i.references.length, f.id).toBeGreaterThan(0);
      for (const r of i.references) expect(r.hz, `${f.id} ${r.voice}`).toBeGreaterThan(0);
      expect(i.problems, f.id).toEqual([]);
    }
  });

  it('names a piece’s knobs by copy and parameter, the cell that holds each', () => {
    const r = compileSource(PIECE(), undefined, { resolve });
    expect(knobsOf(r).map((k) => [k.address, k.cell, k.value, k.live])).toEqual([
      ['bass.cutoff', 'bass_cutoff', 0.42, true],
      ['bass.res', 'bass_res', 0.3, true],
      ['bass.air', 'bass_air', 0, true],
      ['lead.cutoff', 'lead_cutoff', 0.5, true],
      ['lead.res', 'lead_res', 0.3, true],
      ['lead.air', 'lead_air', 0, true],
    ]);
    // (`shape`, which nothing of it reads, isn't copied: no knob; one given by reference is the piece's own cell, its free() the control: no knob)
    const own = compileSource(`&k free(.3, 0..1)\n${PIECE('(cutoff=&k)')}`, undefined, { resolve });
    expect(knobsOf(own).map((k) => k.address)).not.toContain('bass.cutoff');
  });

  it('turns a knob live, heard while the note rings, the same in chunks of any size as whole', () => {
    const still = render(PIECE(), 2).out;
    const turned = render(PIECE(), 2, [['bass_cutoff', 0.05, 0.6]]);
    const at = Math.round(0.6 * RATE) + 64;
    expect(bits(turned.out.subarray(0, Math.round(0.6 * RATE)))).toBe(bits(still.subarray(0, Math.round(0.6 * RATE))));
    expect(apart(turned.out.subarray(at, at + 2400), still.subarray(at, at + 2400))).toBeGreaterThan(-40);
    for (const sizes of [[32], [128, 777], [1, 31, 5000]]) expect(bits(render(PIECE(), 2, [['bass_cutoff', 0.05, 0.6]], sizes).out), String(sizes)).toBe(bits(turned.out));
    expect(turned.rr.turned()).toEqual(new Map([['bass_cutoff', 0.05]]));
    expect(turned.rr.knobs).toEqual(expect.arrayContaining(['bass_cutoff', 'bass_res', 'bass_air', 'lead_cutoff', 'lead_res', 'lead_air']));
    expect(turned.rr.knob('bass_nothing', 0.5, 0)).toBe(false);
  });

  it('keeps a knob into its from line: turned before the piece is the piece with it written (a take written, L27)', () => {
    const turned = render(PIECE(), 2, [
      ['bass_cutoff', 0.15, 0],
      ['lead_res', 0.9, 0],
    ]);
    const kept = withKnobs(PIECE(), turned.r, turned.rr.turned());
    expect(kept.split('\n').slice(0, 2)).toEqual(['&bass loop=C2 from synth(cutoff=0.15)', '&lead from synth(res=0.9)']);
    expect(apart(render(kept, 2).out, turned.out)).toBeLessThan(-100);
  });

  it('turns a knob written 0 live: at 0 the render is as before, turned up it is the piece with it written (#1096)', () => {
    const zero = PIECE('(cutoff=0)');
    const r = compileSource(zero, undefined, { resolve });
    // (as before: each note's track as played, its `unit` left out, renders the same to the bit)
    const events = eventsBetween(plan(r, codeShifts(r), r.off), 0, 2, true, {});
    const bare = events.map((e) =>
      'params' in e && e.params ? { ...e, params: Object.fromEntries(Object.entries(e.params).map(([k, t]) => [k, { ...t, unit: undefined }])) } : e,
    );
    expect(events.some((e) => 'params' in e && Object.values(e.params ?? {}).some((t) => t.unit))).toBe(true);
    const old = createRenderer(r, codeShifts(r));
    old.add(bare as typeof events);
    expect(bits(render(zero, 2).out)).toBe(bits(old.render(2 * RATE).mix[0]));
    expect(knobsOf(r).find((k) => k.address === 'bass.cutoff')).toMatchObject({ value: 0, live: true });
    // turned before the piece: the piece with it written; the air's room likewise
    expect(apart(render(zero, 2, [['bass_cutoff', 0.42, 0]]).out, render(PIECE(), 2).out)).toBeLessThan(-100);
    expect(apart(render(PIECE(), 2, [['lead_air', 0.6, 0]]).out, render(PIECE().replace('&lead from synth', '&lead from synth(air=.6)'), 2).out)).toBeLessThan(-100);
    // turned while it plays: heard, and the same in chunks as whole
    const up = render(zero, 2, [['bass_cutoff', 0.8, 0.6]]);
    const at = Math.round(0.6 * RATE) + 64;
    expect(apart(up.out.subarray(at, at + 2400), render(zero, 2).out.subarray(at, at + 2400))).toBeGreaterThan(-40);
    for (const sizes of [[32], [128, 777]]) expect(bits(render(zero, 2, [['bass_cutoff', 0.8, 0.6]], sizes).out), String(sizes)).toBe(bits(up.out));
    // and back to 0: at its range's bottom again, as written
    const back = render(zero, 2, [
      ['bass_cutoff', 0.8, 0.6],
      ['bass_cutoff', 0, 1.2],
    ]).out;
    const late = Math.round(1.6 * RATE);
    expect(apart(back.subarray(late), render(zero, 2).out.subarray(late))).toBeLessThan(-100);
  });

  it('a free() written inside a template is each copy’s control, kept on its from line (decision 143, point 7)', () => {
    const inside = (id: string) => (id === 'synth' ? SYNTH.replace('lpq=1..12 * &res', 'lpq=free(4, 1..12)') : null);
    const r = compileSource(PIECE(), undefined, { resolve: inside });
    expect(r.diagnostics.filter((d) => d.severity === 'warning')).toEqual([]);
    const controls = controlsOf(r, PIECE());
    expect(controls.map((c) => [c.address, c.written])).toEqual([
      ['bass/param:lpq', false],
      ['lead/param:lpq', false],
    ]);
    // (kept: the head's attribute on its from line, before from, as a use sets one)
    const kept = withHeld(PIECE(), r, new Map([[controls[1]!.index, 9]]));
    expect(kept.split('\n').slice(0, 2)).toEqual(['&bass loop=C2 from synth(cutoff=.42)', '&lead lpq=free(9, 1..12) from synth']);
    const again = compileSource(kept, undefined, { resolve: inside });
    expect(controlsOf(again, kept).map((c) => [c.address, c.value])).toEqual([
      ['bass/param:lpq', 4],
      ['lead/param:lpq', 9],
    ]);
    // (kept again: the from line's attribute moved in place, no second one)
    const twice = withHeld(kept, again, new Map([[controlsOf(again, kept)[1]!.index, 3]]));
    expect(twice.split('\n')[1]).toBe('&lead lpq=free(3, 1..12) from synth');
  });
});

describe('engine, patch, part (decision 131, #1129)', () => {
  // (a patch: the engine's copy with its settings, a macro of its own passed to two of its parameters)
  const PATCH = ['&bass from (&tone)', '&bass s=square from synth(cutoff=&tone, res=&tone)', '&tone .1'].join('\n');
  const both = (id: string) => (id === 'patch' ? PATCH : resolve(id));
  const piece = (bass: string) => `&bar meter("4/4") step=120bpm laps=2\n&line step=8n 0 3 7 12\n${bass}\n&out map=sample [&line * &bass * .5]`;

  it('an engine names none; a patch names the engine it takes, and its panel is its own macros, not the engine’s parameters', () => {
    expect(instrumentOf(SYNTH).engine).toBeNull();
    const i = instrumentOf(PATCH, { resolve: both });
    expect(i.engine).toBe('synth');
    expect(i.heads).toEqual(['bass']);
    expect(i.panel).toEqual([{ name: 'tone', value: 0.1, live: true }]);
    // (its reference and range are the engine's, through the copy)
    expect(i.references.map((x) => x.note)).toEqual(['C3']);
  });

  it('a part takes a patch with loop= alone: it sounds as its voice written out, its macro addressed on the copy and turning both parameters', () => {
    const r = compileSource(piece('&bass loop=A1 from patch(tone=.2)'), undefined, { resolve: both });
    expect(knobsOf(r).map((k) => [k.address, k.value, k.live])).toEqual([['bass.tone', 0.2, true]]);
    const written = piece('&bass s=square loop=A1 lpf=1016 lpq=3.2 room=0 env=&(map=adsr .005 .15 .5 .05)');
    expect(soundsIdentical(written, piece('&bass loop=A1 from patch(tone=.2)'), undefined, { resolve: both })).toBe(true);
  });
});

describe('a part writes loop= alone on an instrument’s copy (decision 131, #1129)', () => {
  // (a sound setting written on a copy's head edits the patch, where a performer that writes the line again from the
  // instrument's id, loop= and its knobs won't keep it: the seed's pieces put it in a patch)
  const instruments = new Set(seedFragments('instruments').map((f) => f.id));
  const allowed = (attr: string) => {
    const key = attr.split('=')[0]!;
    return key === 'loop' || NOT_HEARD.has(key);
  };
  it.each(Object.entries(EXAMPLES))('%s', (_, { source }) => {
    const wrong = source.split('\n').flatMap((raw: string) => {
      const form = readFrom(splitComment(raw)[0].trim());
      if (form?.kind !== 'use' || !instruments.has(form.id)) return [];
      return [...form.head, ...(form.each ?? []).flat()].filter((a) => !allowed(a)).map((a) => `${a} on a copy of ${form.id}`);
    });
    expect(wrong).toEqual([]);
  });
});

describe('an instrument of several voices (decision 123 item 4, #1085)', () => {
  const MIXED = (head: string) =>
    `&bar meter("4/4") step=120bpm\n&n step=4n 0 7\n&sawA s=saw loop=C3\n&sawB s=saw loop=C4\n&hook ${head}[&sawA * .5, &sawB * .25]\n&out map=sample [&n * &hook]`;
  const notes = (text: string) => {
    const r = compileSource(text);
    expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    return eventsBetween(plan(r, codeShifts(r)), 0, 1).map((e) => [e.voice, +e.freq.toFixed(2), e.gains[0]]);
  };

  it('a note line times a head that mixes voices plays each voice, at its gain in the mix', () => {
    expect(notes(MIXED(''))).toEqual([
      ['sawA', 130.81, 0.5],
      ['sawB', 261.63, 0.25],
      ['sawA', 196, 0.5],
      ['sawB', 392, 0.25],
    ]);
  });

  it('the head’s loop= is its first voice’s reference, and moves every voice by the same interval', () => {
    expect(notes(MIXED('loop=D3 '))).toEqual([
      ['sawA', 146.83, 0.5],
      ['sawB', 293.66, 0.25],
      ['sawA', 220, 0.5],
      ['sawB', 440, 0.25],
    ]);
    const { references } = instrumentOf('&hook from\n&sawA s=saw loop=C3\n&sawB s=saw loop=C4\n&hook loop=D3 [&sawA * .5, &sawB * .25]');
    expect(references.map((x) => [x.voice, x.note])).toEqual([
      ['sawA', 'D3'],
      ['sawB', 'D4'],
    ]);
  });

  it('hypercell’s hook as one patch of two saws plays as two copies of its engine did (−100 dB)', () => {
    const now = EXAMPLES.hypercell!.source;
    const lines = ['&hookV tags="synths" loop=C5 from hypercell_hook(time=&hookEcho)', '&hookPart [&hook * &hookV * .26]'];
    for (const line of lines) expect(now).toContain(line);
    const was = now
      .replace(
        lines[0]!,
        '&sawA tags="synths" loop=C5 from synthlead(cutoff=.65, echo=.2, space=.3, time=&hookEcho)\n&sawB tags="synths" loop=527.4 from synthlead(cutoff=.65, echo=0, space=.3, time=&hookEcho)',
      )
      .replace(lines[1]!, '&hookPart [&hook * &sawA * .13, &hook * &sawB * .13]')
      .replace('about=(&hook &hookV)', 'about=(&hook &sawA)');
    const heard = (text: string) => {
      const r = compileSource(text, undefined, { resolve: resolveSeed });
      expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
      const rr = createRenderer(r, codeShifts(r));
      rr.add(eventsBetween(plan(r, codeShifts(r), r.off), 0, 8, true, {}));
      return rr.render(8 * RATE).mix[0];
    };
    expect(apart(heard(now), heard(was))).toBeLessThan(-100);
  });
});
