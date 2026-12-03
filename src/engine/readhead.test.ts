import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';

// #782's rung 3: a read head reads its tape with read= (the twin of a tape's write=); play= is a gate's, and gain= a voice's.
const TAPE = ['&t step=2 0 2', '&tape write=&t step=1 length=4', '&a loop=A4'];
const said = (...lines: string[]) =>
  compileSource([...TAPE, ...lines].join('\n'))
    .diagnostics.filter((d) => d.severity !== 'info')
    .map((d) => `${d.severity}: ${d.message}`);

describe('read heads and gates (#782)', () => {
  it('read= is a read head, as play= with no braid was', () => {
    const now = compileSource([...TAPE, '&h read=&tape at=1', '&out [&h * &a]'].join('\n'));
    const old = compileSource([...TAPE, '&h play=&tape at=1', '&out [&h * &a]'].join('\n'));
    expect(now.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    expect(now.cells.get('h')?.params.play).toBe('tape');
    expect(now.outputs.map((o) => o.id)).toEqual(old.outputs.map((o) => o.id));
  });

  it('play= on a read head reads for a release, and says read=', () => {
    expect(said('&h play=&tape at=1', '&out [&h * &a]')).toEqual([expect.stringMatching(/^warning: play= on a read head is read= now \(#782\): read=&tape/)]);
  });

  it('read= is no gate, and not with play=', () => {
    expect(said('&g read=&t &a')).toContainEqual(expect.stringMatching(/^error: read= is a read head’s, which has no braid/));
    expect(said('&h read=&tape play=&t at=1')).toContainEqual(expect.stringMatching(/^error: read= and play= on one cell/));
    expect(said('&h play=&t read=&tape at=1')).toContainEqual(expect.stringMatching(/^error: read= and play= on one cell/));
  });

  it('gain= on a gate is an error that names level=', () => {
    expect(said('&g play=&t gain=.5 &a')).toContainEqual(expect.stringMatching(/^error: gain= on a gate: a gate's level is level=/));
    expect(said('&g play=&t level=.5 &a').filter((m) => m.startsWith('error'))).toEqual([]);
  });
});
