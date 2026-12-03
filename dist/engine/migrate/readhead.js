export const OLD_HEAD = 'play= on a read head is read= now';
export function readHeads(source, result) {
    const lines = source.split('\n');
    return result.diagnostics.flatMap((d) => {
        if (d.severity !== 'warning' || !d.message.startsWith(OLD_HEAD))
            return [];
        const i = d.span.line - 1;
        const raw = lines[i];
        const at = d.span.col - 1;
        if (raw === undefined || raw.slice(at, at + 'play='.length) !== 'play=')
            return [];
        const after = `${raw.slice(0, at)}read=${raw.slice(at + 'play='.length)}`;
        return [
            {
                id: `readhead:${d.span.line}:${d.span.col}`,
                tool: 'migrate',
                rule: 'readhead',
                title: `a read head reads its tape with read=: ${after.trim()}`,
                before: raw.trim(),
                after: after.trim(),
                apply: (src) => src
                    .split('\n')
                    .map((line, j) => (j === i && line === raw ? after : line))
                    .join('\n'),
            },
        ];
    });
}
