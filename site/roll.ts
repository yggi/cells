/**
 * A block's piano roll: a page of its notes (`ROLL_SECONDS` of them), a bar in its pitch's colour (the family's
 * `pitch-colour`, version 2: hue the pitch class, lightness the octave), its pitch up the side, and a playhead while it
 * plays. A canvas, redrawn as the block is edited and as the playhead turns the page.
 */
import type { Played } from '../src/engine/realize';
import { pitchColour } from '../src/theory/pitchcolour';
import { ROLL_SECONDS } from './pages';

const midi = (freq: number) => 69 + 12 * Math.log2(freq / 440);

const colours = new Map<number, string>();
/** A note's colour, by its pitch to the cent (kept: each is a bisection). */
function colourOf(note: number): string {
  const cents = Math.round(note * 100);
  let hex = colours.get(cents);
  if (hex === undefined) colours.set(cents, (hex = pitchColour(cents / 100).hex));
  return hex;
}

/** Draw `events` on `canvas` at its size on the page, the page starting at `from` (s); `at` the playhead's second, null for none. */
export function drawRoll(canvas: HTMLCanvasElement, events: readonly Played[], at: number | null = null, from = 0): void {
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
    for (const e of pitched) {
      const x = ((e.at - from) / ROLL_SECONDS) * width;
      const w = Math.max(2 * scale, (e.dur / ROLL_SECONDS) * width - scale);
      const y = height - ((midi(e.freq) - lo) / (hi - lo)) * height;
      g.fillStyle = colourOf(midi(e.freq));
      g.fillRect(x, y - row / 2, w, row);
    }
  }
  if (at !== null && at >= from) {
    g.fillStyle = getComputedStyle(canvas).color;
    g.fillRect(((at - from) / ROLL_SECONDS) * width, 0, scale, height);
  }
}
