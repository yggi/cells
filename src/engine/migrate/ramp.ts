/**
 * Ramps (#782's rung 4): a level that ramps to the next value was written `map=lin`, and is `ramp` now, a word of its own
 * as `wrap` is, so `map=` says only what a cell's values are read as. The old spelling still reads, and warns where it is
 * written; each warning is a migration, the same cell spelled the new way, so the two play the same by construction (and
 * are checked so).
 */
import type { CompileResult } from '../program';
import type { Rewrite } from '../rewrite';

/** What the parser says on a ramp written the old way (`parser/cell.ts`). */
export const OLD_RAMP = 'map=lin is ramp now';

/** Each `map=lin`, written `ramp`. */
export function ramps(source: string, result: CompileResult): Rewrite<'ramp'>[] {
  const lines = source.split('\n');
  return result.diagnostics.flatMap((d) => {
    if (d.severity !== 'warning' || !d.message.startsWith(OLD_RAMP)) return [];
    const i = d.span.line - 1;
    const raw = lines[i];
    const at = d.span.col - 1;
    if (raw === undefined || raw.slice(at, at + 'map=lin'.length) !== 'map=lin') return [];
    const after = `${raw.slice(0, at)}ramp${raw.slice(at + 'map=lin'.length)}`;
    return [
      {
        id: `ramp:${d.span.line}:${d.span.col}`,
        tool: 'migrate' as const,
        rule: 'ramp' as const,
        title: `a level that ramps is ramp: ${after.trim()}`,
        before: raw.trim(),
        after: after.trim(),
        apply: (src: string) =>
          src
            .split('\n')
            .map((line, j) => (j === i && line === raw ? after : line))
            .join('\n'),
      },
    ];
  });
}
