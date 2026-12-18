import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { NATIVE, vectors } from './native-vectors';

// #1175: every native vector is what `npm run vectors:native` writes from the examples and the seed instruments, no
// file is left over, and the set stays under its 20 MB bound. A vector that moves is named in `changes/`, as a moved
// event snapshot is.
it('every native vector is current, and the set is at most 20 MB (npm run vectors:native)', () => {
  const files = vectors();
  expect(readdirSync(NATIVE).sort()).toEqual([...files.keys()].sort());
  let bytes = 0;
  for (const [name, content] of files) {
    const disk = readFileSync(join(NATIVE, name));
    bytes += disk.length;
    if (typeof content === 'string') expect(content, name).toBe(disk.toString('utf8'));
    else expect(Buffer.from(content).equals(disk), name).toBe(true);
  }
  expect(bytes).toBeLessThanOrEqual(20e6);
});
