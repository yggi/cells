/**
 * A text with its `from` lines that write levels answered (#799, #1248): each line that takes a built-in plugin-fragment
 * written out as its fill answers, and each that takes a fragment writing levels alone (`writesLevels`: no main, every
 * head a voiceless mix, `metric_accent`) written as the line of levels it plays, a number a step, as the built-in wrote
 * it. What reads a fragment's own lines (Vary, a template's lines alone, a frontend's groove) reads a groove's
 * `&euclidLevel from metric_accent(…)` as `&euclidLevel map=amp step=16n .8 .32 …`. Pure.
 */
import { splitComment } from './edit';
import { BY_FRAGMENT } from './fills';
import { compileSource } from './compile';
import { readFrom } from './parser/use';
import type { Resolve } from './program';
import { eventsBetween, plan } from './realize';
import { levelSeries, valueThen } from './series';
import { expand, writesLevels } from './use';

/**
 * A level as written: six decimals, so the line plays what its copy plays (the built-in wrote three, #799: a sum's
 * `.2712` was its `.271`, a velocity apart at most).
 */
const level = (x: number): string => String(+x.toFixed(6));

const HEAD = /^&([A-Za-z_][A-Za-z0-9_]*)[\s,]/;
const CLOCK = /^&([A-Za-z_][A-Za-z0-9_]*) (?!\[).*\bstep=(\S+)/;
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/**
 * A copy's lines as the one line of levels its head plays over its lap, a step of its clock each: the clock the line of
 * its copy that has a step (`&lv_meter meter("4/4", 16n) step=16n`), its lap the steps of every such line, one step word
 * among them. Null where the copy reads a cell of the piece's (`meter=&grades`), has no clock or two, or doesn't compile
 * alone: then it stays written out as its lines.
 */
function playedLevels(head: string, lines: readonly string[], resolve: Resolve): string | null {
  const clocks = lines.flatMap((l) => {
    const m = CLOCK.exec(l);
    return m ? [{ name: m[1]!, step: m[2]! }] : [];
  });
  const steps = [...new Set(clocks.map((c) => c.step))];
  if (steps.length !== 1) return null;
  const bar = lines.some((l) => l.startsWith('&bar ')) ? [] : ['&bar meter("4/4") step=120bpm'];
  const probe = (n: number) => [`&answer_v s=sine loop=C5`, `&answer_h step=${steps[0]} &answer_v!${n}`, '&answer_out map=sample [&answer_h]'];
  const first = compileSource([...bar, ...lines, ...probe(1)].join('\n'), undefined, { resolve });
  if (!first.ok || first.diagnostics.some((d) => d.severity === 'error')) return null;
  const n = clocks.map((c) => first.cells.get(c.name)?.steps ?? 0).reduce((a, b) => (a && b ? (a * b) / gcd(a, b) : 0));
  if (!n) return null;
  const r = compileSource([...bar, ...lines, ...probe(n)].join('\n'), undefined, { resolve });
  const p = plan(r, () => 0);
  // (a window long enough for its lap, doubled from a bar at 120 bpm until it holds n steps: at most 2^10 bars)
  let at: number[] = [];
  for (let span = 2; at.length < n && span <= 2048; span *= 2)
    at = eventsBetween(p, 0, span)
      .filter((e) => e.voice === 'answer_v')
      .slice(0, n)
      .map((e) => e.at);
  if (at.length !== n) return null;
  const m = p.seriesOf(head);
  const levels = at.map((t) => level(valueThen(levelSeries(p, m, t, t + 1), t, (x) => x.level)));
  return `&${head} map=amp step=${steps[0]} ${levels.join(' ')}`;
}

export const answeredIn = (text: string, resolve: Resolve): string =>
  text
    .split('\n')
    .flatMap((l) => {
      const f = readFrom(splitComment(l)[0].trim());
      if (f?.kind !== 'use') return [l];
      if (BY_FRAGMENT.has(f.id)) return expand(l.trim(), resolve).split('\n').filter(Boolean);
      if (!writesLevels(f.id, resolve)) return [l];
      const lines = expand(l.trim(), resolve).split('\n').filter(Boolean);
      const head = HEAD.exec(l.trim())?.[1];
      const played = head && !/,/.test(l.split(' from ')[0]!) ? playedLevels(head, lines, resolve) : null;
      return played ? [played] : lines;
    })
    .join('\n');
