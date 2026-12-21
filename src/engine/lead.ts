/**
 * Voice leading (#1243): a chord's tones each placed at an octave so the voices move least from the chord before, within a
 * range. Pure: semitones in, semitones out (MIDI's numbers, or any one origin).
 */

/**
 * The chord `tones` (semitones, as written) led from `before`: each tone moved by whole octaves, kept within `range`
 * (each end in it), so the total distance the voices move is least. A voice of the chord before goes to one tone at
 * most, and a tone to one voice: past as many tones as voices, a tone goes nearest any voice; past as many voices as
 * tones, a voice ends. Ties go to the lower octave, then to the order written. With no chord before, as written.
 */
export function leadTones(tones: readonly number[], before: readonly number[], range: readonly [number, number]): number[] {
  if (!before.length || !tones.length) return [...tones];
  // (each tone's places in the range, low to high; a tone with none stays as written)
  const places = tones.map((m) => {
    const out: number[] = [];
    for (let k = Math.ceil((range[0] - m) / 12 - 1e-9); m + 12 * k <= range[1] + 1e-9; k++) out.push(m + 12 * k);
    return out.length ? out : [m];
  });
  // (a tone's nearest place to a pitch, the lower on a tie)
  const nearest = (i: number, x: number) => places[i]!.reduce((best, p) => (Math.abs(p - x) < Math.abs(best - x) - 1e-9 ? p : best));
  const nearestAny = (i: number) => places[i]!.reduce((best, p) => (dist(p) < dist(best) - 1e-9 ? p : best));
  const dist = (p: number) => Math.min(...before.map((x) => Math.abs(p - x)));
  // (the cost of tone i on voice j; a column past the voices is a tone left to its nearest place, a row past the tones a
  // voice that ends)
  const n = Math.max(tones.length, before.length);
  const cost = (i: number, j: number) => (i >= tones.length ? 0 : j >= before.length ? dist(nearestAny(i)) : Math.abs(nearest(i, before[j]!) - before[j]!));
  const to = assign(n, cost);
  return tones.map((_, i) => (to[i]! >= before.length ? nearestAny(i) : nearest(i, before[to[i]!]!)));
}

/**
 * The least-cost assignment of n rows to n columns (Kuhn and Munkres, with potentials, O(n³)): the column of each row.
 * Ties go to the lower column.
 */
export function assign(n: number, cost: (row: number, col: number) => number): number[] {
  const INF = Infinity;
  const u = new Array<number>(n + 1).fill(0);
  const v = new Array<number>(n + 1).fill(0);
  // (p[j]: the row on column j, 1-based, 0 none; way[j]: the column before j on the path)
  const p = new Array<number>(n + 1).fill(0);
  const way = new Array<number>(n + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array<number>(n + 1).fill(INF);
    const used = new Array<boolean>(n + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0]!;
      let delta = INF;
      let j1 = 0;
      for (let j = 1; j <= n; j++) {
        if (used[j]) continue;
        const cur = cost(i0 - 1, j - 1) - u[i0]! - v[j]!;
        if (cur < minv[j]! - 1e-12) {
          minv[j] = cur;
          way[j] = j0;
        }
        if (minv[j]! < delta - 1e-12) {
          delta = minv[j]!;
          j1 = j;
        }
      }
      for (let j = 0; j <= n; j++) {
        if (used[j]) {
          u[p[j]!] = u[p[j]!]! + delta;
          v[j] = v[j]! - delta;
        } else minv[j] = minv[j]! - delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do {
      const j1 = way[j0]!;
      p[j0] = p[j1]!;
      j0 = j1;
    } while (j0);
  }
  const out = new Array<number>(n).fill(0);
  for (let j = 1; j <= n; j++) if (p[j]) out[p[j]! - 1] = j - 1;
  return out;
}
