// Law L24 (docs/language/laws.md, #632): inversion, transposition's other half of the T/I group (L13). The
// action: every pitch term a mix reads, negated, `&tune * &lead` as `(0 - &tune) * &lead` and `(&tune + &walk - 12)` as
// `(0 - &tune - &walk + 12)`. On the events: every frequency mirrored about its voice's own, f as v²/f (semitones from
// the voice negated), at the same times and lengths. Over every example with its `from` lines written in; those it
// doesn't reach, or that hold a pitch it leaves, are listed by name with why. Slow: every example compiled twice.
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { FAMILIES } from './core';
import { EXAMPLES } from './examples';
import { parse } from './parser';
import { codeShifts } from './program';
import { eventsBetween, plan } from './realize';
import type { Expr, Span } from './ast';
import { resolveSeed } from '../repository/library';

const O = { resolve: resolveSeed };
const written = FAMILIES.find((f) => f.key === 'from')!.rewrite;
const SECONDS = 8;

/** Replace each span of `text` (line and column from 1) by its value, right to left so the others stay put. */
function spliced(text: string, edits: readonly (Span & { value: string })[]): string {
  const lines = text.split('\n');
  for (const e of [...edits].sort((a, b) => b.line - a.line || b.col - a.col)) {
    const l = lines[e.line - 1]!;
    lines[e.line - 1] = l.slice(0, e.col - 1) + e.value + l.slice(e.col - 1 + e.len);
  }
  return lines.join('\n');
}

/** A text inverted about its voices: every pitch term its mixes read, negated (a term the compile reads as a pitch). */
function inverted(text: string): string {
  const r = compileSource(text, undefined, O);
  const pitch = new Set<string>();
  for (const o of r.outputs) {
    if (!o.gate && !o.kit && !o.drone) pitch.add(o.cell);
    for (const m of o.mods) if (!m.picks) pitch.add(m.cell);
  }
  const lines = text.split('\n');
  const src = (s: Span) => lines[s.line - 1]!.slice(s.col - 1, s.col - 1 + s.len);
  const spanOf = (e: Expr): Span => (e.k === 'ref' ? e.ref.span : e.span);
  const hasPitch = (e: Expr): boolean => (e.k === 'ref' ? pitch.has(e.ref.name) : e.k === 'sum' ? e.items.some((i) => hasPitch(i.e)) : false);
  const edits: (Span & { value: string })[] = [];
  const factor = (f: Expr): void => {
    if (f.k === 'ref' && pitch.has(f.ref.name)) edits.push({ ...f.ref.span, value: `(0 - ${src(f.ref.span)})` });
    else if (f.k === 'sum' && hasPitch(f)) edits.push({ ...f.span, value: `(0${f.items.map((i) => `${i.sign > 0 ? ' - ' : ' + '}${src(spanOf(i.e))}`).join('')})` });
    else if (f.k === 'prod') f.factors.forEach(factor);
  };
  for (const d of parse(text).cells) if (d.braid.kind === 'list') for (const t of d.braid.tokens) if (t.atom.kind === 'mix') t.atom.exprs.forEach(factor);
  return spliced(text, edits);
}

/** Each event of the first seconds as onset, voice, length and a frequency, sorted. */
function heard(text: string, freq: (f: number, voice: string) => number): string[] {
  const r = compileSource(text, undefined, O);
  expect(r.ok, JSON.stringify(r.diagnostics).slice(0, 300)).toBe(true);
  return eventsBetween(plan(r, codeShifts(r)), 0, SECONDS)
    .map((e) => `${e.at.toFixed(5)} ${e.voice} ${e.dur.toFixed(5)} ${freq(e.freq, e.voice).toFixed(3)}`)
    .sort();
}

/** Out of the action's reach, or holding a pitch it leaves: each example, and why. */
const OUTSIDE: Readonly<Record<string, string>> = {
  // (a voice's own pitch=, a vibrato or a drum's sweep, is the sound's, as a length a sound holds is under L14: kept)
  aksak: "a voice's own pitch=",
  alpha: "a voice's own pitch=",
  bossa: "a voice's own pitch=",
  cellscape2: "a voice's own pitch=",
  electroswing: "a voice's own pitch=",
  ghosts: "a voice's own pitch=",
  pachelbel: "a voice's own pitch=",
  patchbay: "a voice's own pitch=",
  pertonos: "a voice's own pitch=",
  ramps: "a voice's own pitch=",
  royal: "a voice's own pitch=",
  // (a tape's speed bends what it plays: a motor's, which no text's pitch moves)
  echotape: "a tape's varispeed",
  tape: "a tape's varispeed",
  // (a processor hears the notes and answers in a key of its own: a chord mirrored is another chord, law L30's exception)
  pipes: 'a chord built in a key by a processor',
  // (a gate plays its play= line, an attribute: the action reaches only what a mix reads)
  kinderlied: "a gate's play= line",
  radio: "a gate's play= line",
  // (a pitch line in a mix with no voice, a phrase played through an instrument elsewhere: negated there, it is no line)
  daytime: 'a pitch line in a mix with no voice',
  fiveto12: 'a pitch line in a mix with no voice',
  gate: 'a pitch line in a mix with no voice',
  song: 'a pitch line in a mix with no voice',
};

const KEYS = Object.keys(EXAMPLES).filter((k) => !(k in OUTSIDE));
const source = (key: string) => written(EXAMPLES[key as keyof typeof EXAMPLES].source, O);

// law L24
describe('inversion: every frequency mirrored about its voice (L24)', () => {
  it.each(KEYS)('%s: every frequency f as v²/f, at the same times and lengths', (key) => {
    const text = source(key);
    const voices = compileSource(text, undefined, O).cells;
    expect(heard(inverted(text), (f) => f)).toEqual(heard(text, (f, v) => voices.get(v)!.freq ** 2 / f));
  });

  it.each(Object.keys(OUTSIDE))('%s is outside it, and still breaks it', (key) => {
    const text = source(key);
    const inv = inverted(text);
    const r = compileSource(inv, undefined, O);
    if (!r.ok) return;
    const voices = compileSource(text, undefined, O).cells;
    expect(heard(inv, (f) => f)).not.toEqual(heard(text, (f, v) => voices.get(v)!.freq ** 2 / f));
  });
});
