/**
 * A block's piano roll: the notes of its first seconds (`ROLL_SECONDS`), a bar a voice's colour, its pitch up the side,
 * and a playhead while it plays. A canvas, redrawn as the block is edited.
 */
import type { Played } from '../src/engine/realize';
import { ROLL_SECONDS } from './pages';

const midi = (freq: number) => 69 + 12 * Math.log2(freq / 440);

/** Draw `events` on `canvas` at its size on the page; `at` the playhead's second, null for none. */
export function drawRoll(canvas: HTMLCanvasElement, events: readonly Played[], at: number | null = null): void {
  const scale = globalThis.devicePixelRatio || 1;
  const width = Math.max(1, Math.round(canvas.clientWidth * scale));
  const height = Math.max(1, Math.round(canvas.clientHeight * scale));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const g = canvas.getContext('2d');
  if (!g) return;
  g.clearRect(0, 0, width, height);
  const pitched = events.filter((e) => e.freq > 0 && Number.isFinite(e.freq));
  if (pitched.length) {
    const pitches = pitched.map((e) => midi(e.freq));
    const lo = Math.min(...pitches) - 1;
    const hi = Math.max(...pitches) + 1;
    const row = Math.max(2, Math.min(8, (height / (hi - lo)) * 0.8));
    const voices = [...new Set(pitched.map((e) => e.voice))];
    for (const e of pitched) {
      const x = (e.at / ROLL_SECONDS) * width;
      const w = Math.max(2 * scale, (e.dur / ROLL_SECONDS) * width - scale);
      const y = height - ((midi(e.freq) - lo) / (hi - lo)) * height;
      g.fillStyle = `hsl(${(voices.indexOf(e.voice) * 67 + 200) % 360} 65% 65%)`;
      g.fillRect(x, y - row / 2, w, row);
    }
  }
  if (at !== null && at >= 0) {
    g.fillStyle = 'rgba(255,255,255,.7)';
    g.fillRect(((at % ROLL_SECONDS) / ROLL_SECONDS) * width, 0, scale, height);
  }
}
