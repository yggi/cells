import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { codeShifts } from './program';
import { eventsBetween, plan } from './realize';
import { migrate } from './migrate';

// #782's rung 4: a level that ramps is `ramp`, a word of its own as `edge` is; map=lin is its old spelling.
const said = (src: string) =>
  compileSource(src)
    .diagnostics.filter((d) => d.severity !== 'info')
    .map((d) => `${d.severity}: ${d.message}`);
const levels = (src: string) => {
  const r = compileSource(src);
  return eventsBetween(plan(r, codeShifts(r)), 0, 8).map((e) => e.levels.map((l) => [l.at, l.level]));
};

describe('ramp (#782)', () => {
  const piece = (ramp: string) => ['&bar meter("4/4") step=120bpm', `&swell ${ramp} edge step=1m .2 1`, '&t step=1m 0', '&v s=sine loop=C4', '&out [&t * &v * &swell]'].join('\n');

  it('is map=lin, read the same, as the frontends read it', () => {
    expect(levels(piece('ramp'))).toEqual(levels(piece('map=lin')));
    expect(compileSource(piece('ramp')).cells.get('swell')?.map?.kind).toBe('lin');
    expect(said(piece('ramp'))).toEqual([]);
  });

  it('map=lin reads for a release, and says ramp; Migrate rewrites it, inline too', () => {
    expect(said(piece('map=lin'))).toEqual([expect.stringMatching(/^warning: map=lin is ramp now \(#782\)/)]);
    const src = '&v s=sine loop=C4 pitch=&(map=lin loop=5 0 .1 0) # a vibrato\n&swell map=lin edge loop=.25 .2 1\n&o [&v * &swell]';
    const m = migrate(src);
    expect(m.source).toBe(src.replaceAll('map=lin', 'ramp'));
    expect(m.steps).toHaveLength(2);
  });

  it('is said once, and not with another map= yet', () => {
    expect(said('&s ramp ramp 0 1')).toContainEqual(expect.stringMatching(/^error: ramp is given twice/));
    expect(said('&s map=lin ramp 0 1')).toContainEqual(expect.stringMatching(/^error: ramp and map=lin say one thing/));
    expect(said('&s map=db ramp 0 -6')).toContainEqual(expect.stringMatching(/^error: ramp ramps a level as written: with map=db/));
    expect(said('&s map=amp ramp 0 1').filter((m) => m.startsWith('error'))).toEqual([]);
  });
});
