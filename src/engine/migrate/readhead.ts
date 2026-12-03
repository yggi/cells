/**
 * Read heads (#782's rung 3): a tape's read head was written `play=&tape`, and is `read=&tape` now, the twin of a tape's
 * `write=`; `play=` is a gate's alone. The old spelling still reads, and warns where it is written; each warning is a
 * migration, the same head spelled the new way, so the two play the same by construction (and are checked so).
 */
import type { CompileResult } from '../program';
import type { Rewrite } from '../rewrite';

/** What the parser says on a read head written the old way (`parser/cell.ts`). */
export const OLD_HEAD = 'play= on a read head is read= now';

/** Each read head written `play=`, written `read=`. */
export function readHeads(source: string, result: CompileResult): Rewrite<'readhead'>[] {
  const lines = source.split('\n');
  return result.diagnostics.flatMap((d) => {
    if (d.severity !== 'warning' || !d.message.startsWith(OLD_HEAD)) return [];
    const i = d.span.line - 1;
    const raw = lines[i];
    const at = d.span.col - 1;
    if (raw === undefined || raw.slice(at, at + 'play='.length) !== 'play=') return [];
    const after = `${raw.slice(0, at)}read=${raw.slice(at + 'play='.length)}`;
    return [
      {
        id: `readhead:${d.span.line}:${d.span.col}`,
        tool: 'migrate' as const,
        rule: 'readhead' as const,
        title: `a read head reads its tape with read=: ${after.trim()}`,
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
