import { describe, expect, it } from 'vitest';
import { migrate } from './index';
import { EXAMPLES } from '../examples';
import { LIBRARY, resolveSeed } from '../../repository/library';

// Migrate holds few rules before 1.0.0 (the owner on #643): a retired form is an error, and nothing rewrites it, but for a
// release of grace the owner rules (#782's read heads). Its law (L4): a text of the language today is left as it is, and
// a card that says what the piece is stays.
const SEED = { resolve: resolveSeed };

describe('Migrate (decision 049, #643)', () => {
  // law L4
  it('changes no example and no fragment of the seed library, and leaves a card that says what the piece is (a file’s, not a text’s)', () => {
    for (const [key, p] of Object.entries(EXAMPLES)) expect([key, migrate(p.source, SEED).steps]).toEqual([key, []]);
    for (const f of LIBRARY) expect([f.id, migrate(f.text, SEED).steps]).toEqual([f.id, []]);
    const src = '&piece label="A"\n&x 0';
    expect(migrate(src).source).toBe(src);
  });

  // #782: a read head written play= is read= now
  it('writes a read head read=, each as it plays, and leaves a gate’s play= alone', () => {
    const src = ['&t step=2 0 2', '&tape write=&t step=1 length=4', '&a loop=A4', '&h play=&tape at=1 # a head', '&g play=&t &a', '&out [&h * &a]'].join('\n');
    const m = migrate(src);
    expect(m.source).toBe(src.replace('&h play=', '&h read='));
    expect(m.steps).toEqual(['a read head reads its tape with read=: &h read=&tape at=1 # a head']);
  });
});
