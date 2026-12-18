/**
 * The site's one player: cells' own host shell (decision 124), made at the first ▶ (a browser starts sound only on a
 * gesture). One block plays at a time; ▶ on another takes over, heard from its start.
 */
import { createLivePlayer, type LivePlayer } from '../web/index';

/**
 * The ring's depth in frames: 8192, 171 ms at 48 kHz. An edit is heard that much later, which a page of samples can
 * afford; the shell's default (3072) went late while the worker compiled an edited piece on a loaded machine.
 */
const RING = 8192;

let shell: Promise<LivePlayer> | null = null;
/** The shell once made, and the context's second the piece playing now is heard from (null while silent). */
let made: LivePlayer | null = null;
let started: number | null = null;

function player(): Promise<LivePlayer> {
  shell ??= createLivePlayer({ worker: new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), ring: RING }).then((s) => (made = s));
  return shell;
}

/**
 * Play `text` from its start; resolves with what the compiler said where it didn't load. The context is held while the
 * worker compiles it, so its start isn't heard late.
 */
export async function play(text: string): Promise<string | null> {
  const s = await player();
  const context = s.context instanceof AudioContext ? s.context : null;
  if (context?.state === 'running') await context.suspend();
  const got = await s.load(text, undefined, { from: 0 });
  if (context) await context.resume();
  started = got.ok ? s.context.currentTime + s.latency : null;
  return got.ok ? null : (got.diagnostics.find((d) => d.severity === 'error')?.message ?? 'it does not compile');
}

/** Swap an edited text in, keeping the beat (heard a ring later). */
export async function swap(text: string): Promise<void> {
  if (shell) await (await shell).load(text);
}

/** Silence, and the context suspended so a page at rest costs nothing. */
export async function stop(): Promise<void> {
  if (!shell) return;
  const s = await shell;
  started = null;
  await s.load('', undefined, { from: 0 });
  if (s.context instanceof AudioContext) await s.context.suspend();
}

/** The second of the piece heard now, by the context's clock since ▶ and the ring's depth; null while silent. */
export function heardAt(): number | null {
  return made && started !== null ? Math.max(0, made.context.currentTime - started) : null;
}

/** The shell's counts (blocks played, late quanta), for a check in a browser; null before the first ▶. */
export async function stats(): Promise<{ readonly played: number; readonly late: number } | null> {
  return made ? made.stats() : null;
}
