export function leadTones(tones, before, range) {
    if (!before.length || !tones.length)
        return [...tones];
    const places = tones.map((m) => {
        const out = [];
        for (let k = Math.ceil((range[0] - m) / 12 - 1e-9); m + 12 * k <= range[1] + 1e-9; k++)
            out.push(m + 12 * k);
        return out.length ? out : [m];
    });
    const nearest = (i, x) => places[i].reduce((best, p) => (Math.abs(p - x) < Math.abs(best - x) - 1e-9 ? p : best));
    const nearestAny = (i) => places[i].reduce((best, p) => (dist(p) < dist(best) - 1e-9 ? p : best));
    const dist = (p) => Math.min(...before.map((x) => Math.abs(p - x)));
    const n = Math.max(tones.length, before.length);
    const cost = (i, j) => (i >= tones.length ? 0 : j >= before.length ? dist(nearestAny(i)) : Math.abs(nearest(i, before[j]) - before[j]));
    const to = assign(n, cost);
    return tones.map((_, i) => (to[i] >= before.length ? nearestAny(i) : nearest(i, before[to[i]])));
}
export function assign(n, cost) {
    const INF = Infinity;
    const u = new Array(n + 1).fill(0);
    const v = new Array(n + 1).fill(0);
    const p = new Array(n + 1).fill(0);
    const way = new Array(n + 1).fill(0);
    for (let i = 1; i <= n; i++) {
        p[0] = i;
        let j0 = 0;
        const minv = new Array(n + 1).fill(INF);
        const used = new Array(n + 1).fill(false);
        do {
            used[j0] = true;
            const i0 = p[j0];
            let delta = INF;
            let j1 = 0;
            for (let j = 1; j <= n; j++) {
                if (used[j])
                    continue;
                const cur = cost(i0 - 1, j - 1) - u[i0] - v[j];
                if (cur < minv[j] - 1e-12) {
                    minv[j] = cur;
                    way[j] = j0;
                }
                if (minv[j] < delta - 1e-12) {
                    delta = minv[j];
                    j1 = j;
                }
            }
            for (let j = 0; j <= n; j++) {
                if (used[j]) {
                    u[p[j]] = u[p[j]] + delta;
                    v[j] = v[j] - delta;
                }
                else
                    minv[j] = minv[j] - delta;
            }
            j0 = j1;
        } while (p[j0] !== 0);
        do {
            const j1 = way[j0];
            p[j0] = p[j1];
            j0 = j1;
        } while (j0);
    }
    const out = new Array(n).fill(0);
    for (let j = 1; j <= n; j++)
        if (p[j])
            out[p[j] - 1] = j - 1;
    return out;
}
