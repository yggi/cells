const unused = (taken, base) => {
    let name = base;
    for (let k = 2; taken.has(name); k++)
        name = `${base}${k}`;
    return name;
};
export function readingLines(text, { chord }, readChord = true, card = true) {
    const taken = new Set(text.match(/[A-Za-z_]\w*/g) ?? []);
    const tap = unused(taken, '_barTap');
    const barV = unused(taken, '_barV');
    const chordV = unused(taken, '_chordV');
    const bars = unused(taken, '_bars');
    const chords = unused(taken, '_chords');
    const cell = chordCell(chord);
    const read = readChord && cell !== undefined;
    const sample = card ? ' map=sample' : '';
    const lines = [
        `&${tap} step=1m 0`,
        `&${barV} loop=C4 gain=0`,
        `&${bars}${sample} [&${tap} * &${barV}]`,
        ...(read ? [`&${chordV} loop=C4 gain=0`, `&${chords}${sample} [&${cell} * &${chordV}]`] : []),
    ];
    return { lines, voices: { bars: barV, chords: read ? chordV : null } };
}
export const chordCell = (chord) => chord?.replace(/^&/, '');
