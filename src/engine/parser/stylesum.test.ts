// A style as a sum (decision 146, #954): its genre plus an offset, worked out as the text is parsed, sugar for its numbers.
import { describe, expect, it } from 'vitest';
import { parse } from '.';
import { toCore } from '../core';
import { sumsWritten } from '../core/desugar';
import { compileSource } from '../compile';
import { normalise } from '../normalise';
import { styleAt } from '../styleat';
import { resolveSeed } from '../../repository/library';

const POP = '&pop map=style sync=0.15..0.45 harm=.4 bite=.5 mood=.7';
const cell = (text: string, name = 'sub') => parse(text).cells.find((c) => c.name === name)!;
const values = (text: string, name?: string) => {
  const { braid } = cell(text, name);
  return braid.kind === 'list' ? braid.tokens.map((t) => (t.atom.kind === 'note' ? t.atom.value : NaN)) : [];
};
const errors = (text: string) =>
  compileSource(text)
    .diagnostics.filter((d) => d.severity === 'error')
    .map((d) => d.message);
/** A piece that hears the style: a filter opened by its bite. */
const heard = (sub: string) => [POP, sub, '&bar meter("4/4") step=120bpm', '&l step=4n 0 4', '&v s=saw loop=C2 lpf=300..1200 * &sub[bite]', '&out map=sample [&l * &v]'].join('\n');

describe('a style as a sum', () => {
  it('is the sum of its terms on each axis they name, a point where it writes no area, whatever its genre’s', () => {
    const text = `${POP}\n&sub map=style [&pop + &(map=style harm=.05 bite=.05 mood=-.2)]`;
    expect(values(text)).toEqual([0.3, 0.45, 0.55, 0.5]);
    expect(cell(text).reach).toBeUndefined();
    expect(errors(text)).toEqual([]);
  });

  it('has an area of its own, ± r on every axis', () => {
    expect(cell(`${POP}\n&sub map=style [&pop + &(map=style mood=-.2)] ± .1`).reach).toEqual({ sync: 0.1, harm: 0.1, bite: 0.1, mood: 0.1 });
    expect(cell(`${POP}\n&sub map=style [&pop + &(map=style mood=-.2)] +- .1`).reach).toEqual({ sync: 0.1, harm: 0.1, bite: 0.1, mood: 0.1 });
  });

  it('follows its genre, through a sum of a sum, whichever line comes first', () => {
    const text = (harm: number) => `&subsub map=style [&sub + &(map=style harm=.1)]\n&sub map=style [&pop + &(map=style harm=.05)]\n&pop map=style .3 ${harm} .5 .7`;
    expect(values(text(0.4), 'subsub')).toEqual([0.3, 0.55, 0.5, 0.7]);
    expect(values(text(0.6), 'subsub')).toEqual([0.3, 0.75, 0.5, 0.7]);
  });

  it('is held to the axis', () => {
    expect(values(`${POP}\n&sub map=style [&pop + &(map=style bite=.9 mood=-.9)]`)).toEqual([0.3, 0.4, 1, 0]);
  });

  it('plays as its numbers written out, and the core and a from line write them', () => {
    const sum = heard('&sub map=style [&pop + &(map=style harm=.05 bite=.05 mood=-.2)] ± .1');
    const numbers = heard('&sub map=style sync=0.2..0.4 harm=0.35..0.55 bite=0.45..0.65 mood=0.4..0.6');
    expect(errors(sum)).toEqual([]);
    expect(sumsWritten(sum)).toBe(numbers);
    expect(toCore(sum).source).toBe(toCore(numbers).source);
    expect(styleAt(sum, 0, { cell: 'sub' })).toEqual(styleAt(numbers, 0, { cell: 'sub' }));
    expect(normalise(sum).source).toContain('[&pop + &(map=style harm=.05 bite=.05 mood=-.2)] ± .1');
    // (an area past the axis stays its centre and reach, as decision 132 leaves one)
    expect(sumsWritten(`${POP}\n&sub map=style [&pop + &(map=style mood=.3)] ± .1`)).toContain('mood=1 ± 0.1');
  });

  it('taken from a library brings no genre along, so a piece’s own cell of that name is its own', () => {
    const r = compileSource('&synthPop from styles\n&pop step=2 0 1', undefined, { resolve: resolveSeed });
    expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect([...r.cells.keys()]).toEqual(expect.arrayContaining(['synthPop', 'pop']));
    expect(r.cells.get('pop')!.map?.kind).not.toBe('style');
  });

  it.each([
    ['one term', '&sub map=style [&pop]', /two terms or more/],
    ['a term nobody declares', '&sub map=style [&rock + &(map=style harm=.1)]', /rock/],
    ['itself', '&sub map=style [&sub + &(map=style harm=.1)]', /comes round to &sub itself/],
    ['an axis no term names', '&sub map=style [&(map=style harm=.1) + &(map=style bite=.1)]', /names sync mood/],
    ['an area on a term', '&sub map=style [&pop + &(map=style harm=.1..0.2)]', /the whole sum's/],
    ['a term that is no style', '&sub map=style [&pop + &n]\n&n 3', /&n is a term of a style's sum/],
    ['a term that moves', '&sub map=style [&pop + &m]\n&m map=style sync=free(.3, 0..1) harm=0 bite=0 mood=0', /it moves/],
    ['an axis beside the sum', '&sub map=style harm=.3 [&pop + &(map=style bite=.1)]', /its axes or a sum, not both/],
    ['an axis there isn’t', '&sub map=style [&pop + &(map=style loud=.1)]', /names the axes it moves/],
  ])('refuses %s', (_, line, message) => {
    const said = errors(`${POP}\n${line}`);
    expect(said).toHaveLength(1);
    expect(said[0]).toMatch(message);
  });
});
