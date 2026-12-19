export const VALUES = [8, 4, 2, 1];
const HALVINGS = { 8: 1, 4: 2, 2: 3, 1: 4 };
export const LOOSENESS_FLOOR = 0.08;
export function distance(x, value) {
    return Math.abs(x - value * Math.round(x / value));
}
export const MERGE_LIMIT = 0.75;
function cost(xs, value, looseness) {
    let total = 0;
    xs.forEach((x, i) => {
        total += HALVINGS[value] * Math.LN2 + distance(x, value) ** 2 / (2 * looseness ** 2);
        if (i > 0 && Math.round(x / value) === Math.round(xs[i - 1] / value) && x - xs[i - 1] >= MERGE_LIMIT)
            total = Infinity;
    });
    return total;
}
export function leastCost(xs, looseness) {
    return Math.min(...VALUES.map((value) => cost(xs, value, looseness)));
}
export function valueOf(xs, looseness) {
    let chosen = VALUES.at(-1);
    let least = Infinity;
    for (const value of VALUES) {
        const c = cost(xs, value, looseness);
        if (c < least) {
            chosen = value;
            least = c;
        }
    }
    return chosen;
}
export function snapToValues(xs, start, looseness) {
    if (xs.length === 0)
        return [];
    const rest = xs.slice(1);
    const value = valueOf(rest, looseness);
    return [start, ...rest.map((x) => value * Math.round(x / value))];
}
