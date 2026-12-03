export const OLD_RAMP = 'map=lin is ramp now';
export function ramps(source, result) {
    const lines = source.split('\n');
    return result.diagnostics.flatMap((d) => {
        if (d.severity !== 'warning' || !d.message.startsWith(OLD_RAMP))
            return [];
        const i = d.span.line - 1;
        const raw = lines[i];
        const at = d.span.col - 1;
        if (raw === undefined || raw.slice(at, at + 'map=lin'.length) !== 'map=lin')
            return [];
        const after = `${raw.slice(0, at)}ramp${raw.slice(at + 'map=lin'.length)}`;
        return [
            {
                id: `ramp:${d.span.line}:${d.span.col}`,
                tool: 'migrate',
                rule: 'ramp',
                title: `a level that ramps is ramp: ${after.trim()}`,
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
