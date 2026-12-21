// A generator call that reads a cell keeps its own sliders as controls (#1240's Euclid: euclid(free(5, 0..16), 16, &rotation)).
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { controlsOf } from './addresses';
import { resolveSeed } from '../repository/library';

const lines = (...xs: string[]) => xs.join('\n');
const compiled = (text: string) => {
  const r = compileSource(text, undefined, { resolve: resolveSeed });
  expect(r.diagnostics.filter((d) => d.severity === 'error').map((d) => d.message)).toEqual([]);
  return r;
};
describe('a generator call that reads a cell keeps its sliders (#1240’s Euclid)', () => {
  it('each free(…) beside a cell read is a control, written back where it stands', () => {
    const text = lines('&bar meter("4/4") step=120bpm', '&r 3', '&hits step=16n euclid(&r, free(16, 1..32), free(0, 0..15))', '&lead loop=C4', '&keys map=midi [&hits * &lead]');
    const controls = controlsOf(compiled(text), text);
    expect(controls.map((c) => [c.address, c.value])).toEqual([
      ['hits/param:euclid', 16],
      ['hits/param:euclid#1', 0],
    ]);
    const line = text.split('\n')[2]!;
    for (const c of controls) expect(line.slice(c.spec.span.col - 1, c.spec.span.col - 1 + c.spec.span.len)).toMatch(/^free\(/);
  });
});
