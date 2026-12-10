// Alpha substitution (decision 075, #560; the core property): a cell's name is a name and nothing else. Rename every name a text
// defines, consistently and to names it doesn't write, and it plays what it played (S1), says what it said (its
// diagnostics, the names renamed), and the default performer reads each event as the same part (the feel, decision 063
// §2). Checked over every example twice: its `from` lines written in (the language alone), and as written (the language
// and the library together, where a `from` line renames what it takes). No example is an exception since #560's rungs:
// a drum's note is its `note=`, a `from` line renames what it takes, every fragment reads only what it declares, and the
// default performer reads `part=` and `role=` (the feel's version 3), so the test is the property alone.
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { FAMILIES } from './core';
import { parse, readFrom } from './parser';
import { splitComment } from './edit';
import { codeShifts } from './program';
import { eventsBetween, plan } from './realize';
import { readerByName, readerOf } from './perform/feel';
import { soundsIdentical } from './sameness';
import { expansion, signatureOf } from './use';
import { isAttribute, topTokens } from './parser/use';
import { EXAMPLES } from './examples';
import { resolveSeed } from '../repository/library';

const O = { resolve: resolveSeed };
const NAME = /&([A-Za-z_][A-Za-z0-9_]*)(?![A-Za-z0-9_])/g;

/**
 * A text's `from` lines written so that each says what it takes by the fragment's name (decision 075 §3a–b): a
 * collection's `&bd` as `&bd=bd`, a template's several heads likewise, and a `*` as the names it gave, but those the
 * text defines itself. A template of one head is renamed by its line already (`&x from dorian D`). It plays as written;
 * renamed, `&bd=bd` is `&zq0=bd`, the fragment's word kept. With the names each such line binds.
 */
function explicit(text: string): { text: string; names: string[] } {
  if (!/\sfrom(\s|$)/.test(text)) return { text, names: [] };
  const x = expansion(text, O);
  const mine = new Set(own(text));
  const names: string[] = [];
  const out = text.split('\n').map((raw, i) => {
    const [code, comment] = splitComment(raw);
    const f = readFrom(code.trim().split(/\s+/).join(' '));
    if (f?.kind !== 'use') return raw;
    const t = resolveSeed(f.id);
    const s = t === null ? null : signatureOf(t);
    if (s && s.names.length === 1) return raw;
    const gave = x.takes.find((u) => u.span.line === i + 1)?.gave ?? [];
    const pairs = f.names ? f.names.map((n, k) => [n, f.takes![k]!] as const) : (s ? s.names : gave.filter((n) => !mine.has(n.slice(1)))).map((n) => [n, n] as const);
    names.push(...pairs.map(([n]) => n.slice(1)));
    // (\`&bd=bd\`, written out even where the two are one: renamed, it is \`&zq0=bd\`; each name's own attributes after it,
    // #684, and the line's after the last)
    const each = f.each;
    const left = pairs.map(([n, t], k) => [`${n}=${t.slice(1)}`, ...(each && k < pairs.length - 1 ? (each[k] ?? []) : [])].join(' ')).join(', ');
    const at = topTokens(code).find((w) => w.text === 'from')!.at;
    const attributes = each ? [...f.head] : topTokens(code.slice(0, at)).flatMap((w) => (isAttribute(w.text) ? [w.text] : []));
    return `${/^\s*/.exec(code)![0]}${[left, ...attributes].join(' ')} ${code.slice(at)}${comment}`;
  });
  return { text: out.join('\n'), names };
}

/** The text with each of `names` renamed to a fresh name (`&zq0` …), everywhere it is written: what the renaming was, and the text. */
function renamed(whole: string, names: readonly string[]): { text: string; back: (s: string) => string } {
  const text = explicit(whole).text;
  const written = new Set([...text.matchAll(NAME)].map((m) => m[1]!));
  const to = new Map<string, string>();
  let k = 0;
  for (const n of names) {
    let fresh = `zq${k++}`;
    while (written.has(fresh)) fresh = `zq${k++}`;
    to.set(n, fresh);
  }
  const from = new Map([...to].map(([a, b]) => [b, a]));
  const swap = (m: ReadonlyMap<string, string>) => (s: string) => s.replace(NAME, (w, n: string) => (m.has(n) ? `&${m.get(n)}` : w));
  return { text: swap(to)(text), back: swap(from) };
}

/** What a text says, sorted, each message read back through `back` (the renaming undone). */
const said = (text: string, back: (s: string) => string = (s) => s) =>
  compileSource(text, undefined, O)
    .diagnostics.map((d) => `${d.severity}: ${back(d.message)}`)
    .sort();

/** The part the default performer reads each event as, in order (the feel's `readerOf`): the first 8 seconds. */
function parts(text: string): string[] {
  const r = compileSource(text, undefined, O);
  const read = readerOf(r);
  return eventsBetween(plan(r, codeShifts(r)), 0, 8, true).map((e) => {
    const p = read(e.output);
    return p ? `${p.part}${p.role ? `:${p.role}` : ''}` : '-';
  });
}

/** Does the renamed text play, say and get read as the text does? Each that doesn't, by its name. */
function broken(text: string, names: readonly string[]): string[] {
  const r = renamed(text, names);
  return [
    ...(soundsIdentical(text, r.text, undefined, O) ? [] : ['sound']),
    ...(JSON.stringify(said(text)) === JSON.stringify(said(r.text, r.back)) ? [] : ['diagnostics']),
    ...(JSON.stringify(parts(text)) === JSON.stringify(parts(r.text)) ? [] : ['feel']),
  ];
}

const own = (text: string) => [...new Set(parse(text).cells.map((d) => d.name))].filter((n) => !n.startsWith('λ'));
const written = FAMILIES.find((f) => f.key === 'from')!.rewrite;

/** The names a text binds itself: its own lines' and every name its `from` lines take (decision 075 §3a–b). */
function bound(text: string): string[] {
  const heads: string[] = [];
  for (const raw of text.split('\n')) {
    const f = readFrom(splitComment(raw)[0].trim().split(/\s+/).join(' '));
    if (f?.kind !== 'use' || f.names?.length !== 1) continue;
    const t = resolveSeed(f.id);
    const s = t === null ? null : signatureOf(t);
    if (s && s.names.length === 1) heads.push(f.names[0]!.slice(1));
  }
  return [...new Set([...own(text), ...heads, ...explicit(text).names])];
}

// law L1
describe('alpha substitution: every name a text defines renamed, it plays, says and reads as it did', () => {
  describe('the language: each example with its from lines written in, every name renamed', () => {
    it.each(Object.entries(EXAMPLES))('%s', (key, p) => {
      const text = written(p.source, O);
      expect(broken(text, own(text))).toEqual([]);
    });
  });

  describe('the language and its library: each example as written, every name it binds renamed', () => {
    it.each(Object.entries(EXAMPLES))('%s', (key, p) => {
      const text = p.source;
      expect(broken(text, bound(text))).toEqual([]);
    });
  });

  // (what a name gave, the value gives: wherever a line's name was a role or a part, its declared value is the same one.
  // A value may say more than a name did, a role on a line whose name says none: a taken fragment's inner line, renamed
  // after the head that needs it (`finaleDrums_kick`, #944), or a line named for what it plays (`clap`, `hats`, #715))
  const givenByName = (r: ReturnType<typeof compileSource>) => {
    const byName = readerByName(r);
    return r.outputs.map((o) => o.id).flatMap((id) => (byName(id) === null ? [] : [[id, byName(id)] as const]));
  };
  const asValues = (r: ReturnType<typeof compileSource>, ids: readonly string[]) => ids.map((id) => [id, readerOf(r)(id)] as const);

  it('the default performer reads every example as it read by names before: the values the names gave are written (feel v3, #560 rung 2)', () => {
    for (const [key, p] of Object.entries(EXAMPLES)) {
      const r = compileSource(p.source, undefined, O);
      const named = givenByName(r);
      expect(
        asValues(
          r,
          named.map(([id]) => id),
        ),
        key,
      ).toEqual(named);
    }
    // (and where a value says more: Electro swing drums' lines write roles no name of theirs says, #715)
    const r = compileSource(EXAMPLES.electroswing.source, undefined, O);
    const read = readerOf(r);
    const kit = r.outputs.filter((o) => o.id.startsWith('kit:voices:'));
    expect(Object.fromEntries(kit.map((o) => [o.id.split(':')[2], read(o.id)?.role]))).toEqual({ kick: 'kick', clap: 'backbeat', hats: 'hat', ticks: 'hat', ghosts: 'ghost' });
  });

  it('a taken fragment’s inner drum lines keep their roles by value, renamed after the head that needs them (#944)', () => {
    const text = ['&bar meter("4/4") step=120bpm', '&key scale(minor, D)', '&finaleDrums from finale &key', '&out map=sample [&finaleDrums]'].join('\n');
    const r = compileSource(text, undefined, O);
    expect(r.diagnostics).toEqual([]);
    const kit = r.outputs.filter((o) => o.id.startsWith('kit:voices:'));
    expect(kit.map((o) => [o.id.split(':')[2], readerOf(r)(o.id)?.role])).toEqual([
      ['finaleDrums_kick', 'kick'],
      ['finaleDrums_backbeat', 'backbeat'],
      ['finaleDrums_hat', 'hat'],
    ]);
    // (no name of theirs gives a role, so nothing a name gave is lost)
    expect(givenByName(r).filter(([id]) => id.startsWith('kit:voices:'))).toEqual([]);
  });

  it('the meter, the key, the tempo, the tonic and the harmony have no names of their own', () => {
    const text = [
      '&bar from bar &tempo',
      '&tempo step=96bpm',
      '&key from diatonic(mode=dorian) &tonic',
      '&tonic D',
      '&harm over=&key step=1m [0,2,4] [3,5,7]',
      '&walk from walking_bass &harm',
      '&v s=saw loop=C2',
      '&out map=sample [&walk * &v]',
    ].join('\n');
    expect(said(text)).toEqual([]);
    expect(broken(text, bound(text))).toEqual([]);
    expect(renamed(text, bound(text)).text).not.toMatch(/&(bar|tempo|key|tonic|harm|walk)\b/);
  });

  it('a from line renames what it takes: a collection’s cells, a `*`, a template’s several heads (decision 075 §3a–b)', () => {
    const text = [
      '&bar from bar &tempo',
      '&tempo step=120bpm',
      '&bd, &sd from gm_kit',
      '* from envelopes',
      '&beat step=8n &bd ~ &sd ~',
      '&out map=sample [&beat]',
      '&key from diatonic(mode=ionian) C',
      '&line over=&key step=4n 0 2 4 2',
      '&bass, &bassOut from bass_performer &line',
    ].join('\n');
    expect(said(text).filter((d) => d.startsWith('error'))).toEqual([]);
    expect(broken(text, bound(text))).toEqual([]);
    const r = renamed(text, bound(text)).text;
    expect(r).toMatch(/^&zq\d+=bd, &zq\d+=sd from gm_kit$/m);
    expect(r).not.toMatch(/^\* from/m);
    expect(r).toMatch(/^&zq\d+=bass, &zq\d+=bassOut from bass_performer &zq\d+$/m);
    expect(r).not.toMatch(/&(bd|sd|beat|bass|bassOut)\b/);
  });
});
