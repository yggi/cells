import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { decode } from '../src/engine/core/bytecode';
import { readFrom } from '../src/engine/parser/use';
import { splitComment } from '../src/engine/edit';
import { createPlayer } from '../src/engine/player';
import { resolveSeed } from '../src/repository/library';
import { NATIVE, pressedPiece, RATE, SECONDS, vectors } from './native-vectors';
import { readdirSync } from 'node:fs';

// The quick half of #1175's check (the whole set is `native-vectors.slow.test.ts`'s): two vectors, an example and an
// instrument, are what `npm run vectors:native` writes, and each reads as what it says.
const read = (name: string) => readFileSync(join(NATIVE, name));

it('an example’s and an instrument’s vectors are current (npm run vectors:native)', () => {
  const files = vectors(new Set(['oscillator', 'synthbass']));
  expect([...files.keys()].sort()).toEqual(['oscillator.json', 'synthbass.f32', 'synthbass.json']);
  for (const [name, content] of files)
    if (typeof content === 'string') expect(content, name).toBe(read(name).toString('utf8'));
    else expect(Buffer.from(content).equals(read(name)), name).toBe(true);
});

it('a vector’s bytecode is its core, and an instrument’s render its length', () => {
  for (const id of ['oscillator', 'synthbass']) {
    const v = JSON.parse(read(`${id}.json`).toString('utf8')) as { core: string; bytecode: string; events: unknown[]; tree: unknown[] };
    expect(decode(new Uint8Array(Buffer.from(v.bytecode, 'base64')))).toBe(v.core);
    expect(v.tree.length).toBeGreaterThan(0);
  }
  expect(read('synthbass.f32').length).toBe(4 * Math.round(RATE * SECONDS));
});

it('an instrument is silent until its key: no voice of gm_kit drones under the one pressed', () => {
  const v = JSON.parse(read('gm_kit.json').toString('utf8')) as { core: string; press: { voice: string; load: string } };
  expect(v.press.load).toBe(pressedPiece(v.core, v.press.voice));
  const player = createPlayer({ compile: { resolve: resolveSeed } });
  expect(player.load(v.press.load, 0).ok).toBe(true);
  expect(player.render(RATE / 4).mix[0]!.every((x) => x === 0)).toBe(true);
});

// #1201: a device has no library, so no core takes from one. A `from` line in a core is a signature (a template's, or a
// part's in a file of parts, 082), which takes nothing; a collection's declaration (`* from style=…`, 089) plays nothing,
// is gone from a piece's core and stays only as an instrument collection's first line, cored as written.
it('no core takes from the library: each from line in one is a signature', () => {
  const taking = readdirSync(NATIVE)
    .filter((n) => n.endsWith('.json') && n !== 'index.json')
    .flatMap((name) => {
      const { core, kind } = JSON.parse(read(name).toString('utf8')) as { core: string; kind: string };
      return core.split('\n').flatMap((l, i) => {
        const form = readFrom(splitComment(l)[0].trim());
        const declared = form?.kind === 'declaration' && i === 0 && kind === 'instrument';
        return form && form.kind !== 'signature' && !declared ? [`${name}: ${l.trim()}`] : [];
      });
    });
  expect(taking).toEqual([]);
});
