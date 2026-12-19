export const CORRECTION_STEPS = 0.6;
export const CORRECTION_REACH = 2;
const pcOf = (note) => ((note % 12) + 12) % 12;
export const inClasses = (note, classes) => classes.some((c) => pcOf(c) === pcOf(note));
function fits(n, scale, chordAt) {
    const chord = chordAt?.(n.position);
    return inClasses(n.note, chord ?? scale);
}
function corrects(wrong, right, scale, chordAt) {
    const gap = right.position - wrong.position;
    const apart = Math.abs(right.note - wrong.note);
    return right.source === wrong.source && gap > 0 && gap <= CORRECTION_STEPS && apart > 0 && apart <= CORRECTION_REACH && fits(right, scale, chordAt);
}
export function withoutMissteps(notes, scale, chordAt) {
    return notes.filter((wrong) => {
        if (fits(wrong, scale, chordAt))
            return true;
        if (wrong.end !== null && wrong.end - wrong.position > CORRECTION_STEPS)
            return true;
        return !notes.some((right) => corrects(wrong, right, scale, chordAt));
    });
}
