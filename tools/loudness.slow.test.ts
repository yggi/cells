/**
 * Every example's `trim:` is what the loudness check measures, within `STALE_DB` (#1215), and keeps its peak under the
 * ceiling (#1204): a change that moves how loud a piece is fails here, and `npm run loudness -- --write <key>` writes it again.
 */
import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../src/engine/examples';
import { pieceMeta } from '../src/engine/parser';
import { measure, stale, written } from './loudness';

describe("every example's trim is current (npm run loudness)", () => {
  for (const [key, { file }] of Object.entries(EXAMPLES))
    it(key, () => {
      const trim = pieceMeta(file)?.trim ?? 1;
      const measured = measure(key);
      expect(stale(trim, measured), `trim: ${written(trim)}, measured ${written(measured.trim)}: npm run loudness -- --write ${key}`).toBe(false);
    });
});
