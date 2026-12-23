/**
 * The worker (decision 124): the pure player (`createPlayer`, #1079) behind messages. A host's worker file is one line,
 * `serve(self, { resolve, sounds })`, so its bundler builds the worker as it builds any; the worker answers the page (loads, sets,
 * knobs, keys pressed and let go, taps opened, takes of a live input, stats) and fills the worklet's ring through their own channel, the page out of the way. It keeps no timer: the
 * worklet's asking drives it, so a page throttled in the background (a phone's screen off) doesn't starve the ring.
 * A tap's readings (decision 133) go to the page as the blocks are rendered, one message a period: the page keeps them
 * until they are heard. While it probes (#1161), the onsets laid go to the page each time the worklet asks, with the
 * worklet's clock then; a worker that doesn't probe sends nothing more. What the worklet's inputs played (decision 118)
 * comes on the worklet's channel, before the blocks it is heard in are asked for, and goes to the player as it comes.
 *
 * A load compiles as its message arrives, and the worker renders nothing meanwhile (#1188): so before it compiles a piece
 * while one plays, it renders ahead the blocks the compile would cost (`LOAD_COVER` times the longest load it has
 * measured, `LOAD_AHEAD` at most) and sends them unasked, and answers that many of the worklet's asks with nothing after.
 * The ring is deeper by them through the compile, and the worklet plays no late quantum; the new piece takes over after
 * them, as it would after the quanta played late, but the clock doesn't slip. A host that presses keys ahead turns it
 * off (`loadAhead: 0`, #1279): a key for a frame already rendered would be heard late.
 */
import { createPlayer, type Player } from '../src/engine/player';
import type { Window } from '../src/engine/schedule';
import { createTaps, MIX, type Taps } from '../src/engine/taps';
import type { FromWorker, FromWorklet, ShellOnset, ShellStats, ToWorker, ToWorklet } from './protocol';

/** What a worker needs of its global scope: its messages, both ways. */
export interface WorkerScope {
  postMessage(message: unknown, transfer?: ArrayBuffer[]): void;
  addEventListener(type: 'message', listener: (event: { readonly data: unknown }) => void): void;
}

/** A recording as a voice plays it: its rate and its channels (the language's `Sound`, by its own name here). */
export interface ShellSound {
  readonly rate: number;
  readonly channels: readonly Float32Array[];
}

export interface ServeOptions {
  /** Where a piece's `from` lines find their fragments (`resolveSeed` for the seed library). */
  readonly resolve?: (id: string, hash?: string) => string | null;
  /**
   * The recordings its `s=sound(…)` voices play (decision 115), by what is inside the parentheses. The host fills it in
   * its own messages as its library changes, as `resolve` is its own: a voice reads it when a load builds it, so a
   * recording handed in before the load that plays it is heard (#1095).
   */
  readonly sounds?: ReadonlyMap<string, ShellSound>;
  /**
   * The most rendered ahead for a load while a piece plays (s; `LOAD_AHEAD` where left out, #1188). 0 for a host that
   * presses keys ahead of the frames they fall on, as Jambot's band does: a key pressed for a frame rendered ahead
   * already is heard late (`inputLate`), so its notes would land late through every load (#1279); such a host keeps a
   * ring deep enough to play through a compile instead.
   */
  readonly loadAhead?: number;
}

/** How many times the longest load measured a load before another is covered by blocks rendered ahead (#1188). */
export const LOAD_COVER = 1.5;
/** The most rendered ahead for a load (s): a compile longer than that plays late quanta past it. */
export const LOAD_AHEAD = 1;

/** A port a block crosses: the worklet's end of the channel the page hands over. */
interface BlockPort {
  postMessage(message: unknown, transfer: ArrayBuffer[]): void;
  onmessage: ((event: { readonly data: unknown }) => void) | null;
}

/** Serve the player on a worker's scope. */
export function serve(scope: WorkerScope, options: ServeOptions = {}): void {
  const loadAhead = Math.max(0, options.loadAhead ?? LOAD_AHEAD);
  let player: Player | null = null;
  let taps: Taps | null = null;
  let voices = false;
  let probing: boolean | 'stages' = false;
  /** The mix cells tapped (#1165), each rendered as its own stem. */
  const mixes = new Set<string>();
  let chunk = 0;
  let late = 0;
  let clock: ShellStats['clock'] = null;
  let worst = 0;
  let total = 0;
  let blocks = 0;
  /** Blocks the worklet asked for before the first piece loaded: owed, so the first piece is heard from its start. */
  let owed = 0;
  let loaded = false;
  /** Blocks sent ahead of a load (#1188): that many of the worklet's asks are answered already. */
  let ahead = 0;
  /** The longest a load has taken (ms). */
  let longest = 0;
  let port: BlockPort | null = null;
  const reply = (m: FromWorker) => scope.postMessage(m);

  /** The worklet asks for blocks: those sent ahead answer the first of them. */
  const fill = (asked: number) => {
    if (!loaded) return void (owed += asked);
    const count = Math.max(0, asked - ahead);
    ahead -= asked - count;
    send(count);
  };
  const send = (count: number) => {
    const onsets: ShellOnset[] = [];
    for (let i = 0; i < count && player && port; i++) {
      const at = player.position;
      const t0 = performance.now();
      const got = player.render(chunk);
      const ms = performance.now() - t0;
      worst = Math.max(worst, ms);
      total += ms;
      blocks++;
      for (const f of taps?.feed(got, at) ?? []) {
        if (!f.readings.length) continue;
        const transfer = f.readings.flatMap((r) => [r.wave?.buffer, r.spectrum?.buffer]).filter((b) => b !== undefined) as ArrayBuffer[];
        scope.postMessage({ type: 'taps', taps: f, clock } satisfies FromWorker, transfer);
      }
      if (probing) onsets.push(...player.onsets());
      const block: ToWorklet = { type: 'block', at, left: got.mix[0], right: got.mix[1], ...(got.cards ? { cards: got.cards } : {}) };
      port.postMessage(
        block,
        [got.mix, ...(got.cards ?? [])].flatMap((x) => x.map((c) => c.buffer as ArrayBuffer)),
      );
    }
    if (probing) reply({ type: 'onsets', onsets, clock });
  };

  scope.addEventListener('message', ({ data }) => {
    const m = data as ToWorker;
    try {
      switch (m.type) {
        case 'init': {
          chunk = m.chunk;
          voices = !!m.voices;
          probing = m.probe ?? false;
          taps = createTaps({ sampleRate: m.sampleRate, ...(m.hz ? { hz: m.hz } : {}) });
          player = createPlayer({
            sampleRate: m.sampleRate,
            ...(voices ? { tracks: 'voices' as const } : {}),
            ...(m.cards ? { cards: m.cards } : {}),
            ...(m.window ? { window: m.window } : {}),
            ...(probing ? { probe: probing } : {}),
            ...(options.sounds ? { sounds: options.sounds } : {}),
            compile: options.resolve ? { resolve: options.resolve } : {},
          });
          port = m.port as BlockPort;
          port.onmessage = (e) => {
            const w = e.data as FromWorklet;
            // (what an input played, before the blocks it falls in are asked for: decision 118)
            if (w.type === 'input') return void player?.input(w.name, w.at, w.channels);
            if (w.type !== 'need') return;
            late = w.late;
            if (w.frame > 0) clock = { frame: w.frame, context: w.context };
            fill(w.count);
          };
          return;
        }
        case 'load': {
          // (the blocks the compile would cost, rendered first while a piece plays: #1188)
          if (loaded && port && longest > 0) {
            const cover = Math.ceil((Math.min(loadAhead * 1000, longest * LOAD_COVER) * player!.sampleRate) / 1000 / chunk);
            if (cover > 0) {
              send(cover);
              ahead += cover;
            }
          }
          const t0 = performance.now();
          const l = player!.load(m.code, m.at, {
            ...(m.from === undefined ? {} : { from: m.from }),
            ...(m.paused ? { paused: true } : {}),
            ...(m.fed ? { fed: true } : {}),
            ...(m.trim === undefined ? {} : { trim: m.trim }),
          });
          if (l.ok) longest = Math.max(longest, performance.now() - t0);
          reply({
            type: 'loaded',
            id: m.id,
            loaded: {
              ok: l.ok,
              at: l.at,
              ...(l.from === undefined ? {} : { from: l.from }),
              ...(l.cards ? { cards: l.cards } : {}),
              diagnostics: l.diagnostics.map((d) => ({ severity: d.severity, message: d.message, line: d.span.line })),
            },
          });
          if (l.ok && !loaded) ((loaded = true), fill(owed), (owed = 0));
          return;
        }
        case 'set':
        case 'knob': {
          const frame = m.at === undefined ? player!.position : Math.round(m.at * player!.sampleRate);
          const ok = m.type === 'set' ? player!.set(m.free, m.value, m.at) : player!.knob(m.cell, m.value, m.at);
          return reply({ type: 'moved', id: m.id, moved: { ok, frame: Math.max(frame, player!.position) } });
        }
        case 'press': {
          const p = player!.press(m.voice, m.key, m.velocity ?? 1, m.at);
          const pressed = {
            ok: p.ok,
            frame: p.at === null ? null : Math.round(p.at * player!.sampleRate),
            ...(p.why ? { why: p.why } : {}),
            ...(p.stole !== undefined ? { stole: p.stole } : {}),
          };
          return reply({ type: 'pressed', id: m.id, pressed });
        }
        case 'hand': {
          const h = m.hand;
          const p =
            h.kind === 'strike'
              ? player!.strike(m.cell, h.x, h.exciter, m.at)
              : h.kind === 'damp'
                ? player!.damp(m.cell, h.on, m.at)
                : h.kind === 'bow'
                  ? player!.bow(m.cell, h.amount, m.at)
                  : h.kind === 'scrub'
                    ? player!.scrub(m.cell, h.u, m.at)
                    : player!.grab(m.cell, h.speed, m.at);
          const pressed = { ok: p.ok, frame: p.at === null ? null : Math.round(p.at * player!.sampleRate), ...(p.why ? { why: p.why } : {}) };
          return reply({ type: 'pressed', id: m.id, pressed });
        }
        case 'lay': {
          // (a cells Window, as the page took it from windowAt: the shell's own type only names its shape)
          const l = player!.lay(m.window as Window, m.at, m.scale ?? 1);
          const pressed = { ok: l.ok, frame: l.at === null ? null : Math.round(l.at * player!.sampleRate), ...(l.why ? { why: l.why } : {}) };
          return reply({ type: 'pressed', id: m.id, pressed });
        }
        case 'pause': {
          const frame = m.at === undefined ? player!.position : Math.round(m.at * player!.sampleRate);
          const ok = m.on ? player!.pause(m.at) : player!.play(m.at);
          return reply({ type: 'moved', id: m.id, moved: { ok, frame: Math.max(frame, player!.position) } });
        }
        case 'release': {
          const frame = m.at === undefined ? player!.position : Math.round(m.at * player!.sampleRate);
          const ok = player!.release(m.voice, m.key, m.at);
          return reply({ type: 'moved', id: m.id, moved: { ok, frame: Math.max(frame, player!.position) } });
        }
        case 'tap': {
          if (m.source !== MIX && !voices)
            return reply({ type: 'tapped', id: m.id, tapped: { ok: false, why: "the shell renders the mix alone: a voice is tapped where it renders voices ('voices: true')" } });
          try {
            taps!.open(m.source, m.ask ?? {});
          } catch (e) {
            if (!(e instanceof RangeError)) throw e;
            return reply({ type: 'tapped', id: m.id, tapped: { ok: false, why: e.message } });
          }
          // (a mix cell's sum is rendered once tapped, #1165: from the next window laid)
          if (m.source.startsWith('mix:')) player!.tapMixes([...mixes.add(m.source.slice('mix:'.length))]);
          return reply({ type: 'tapped', id: m.id, tapped: { ok: true } });
        }
        case 'untap': {
          const ok = taps!.close(m.source);
          if (m.source.startsWith('mix:') && mixes.delete(m.source.slice('mix:'.length))) player!.tapMixes([...mixes]);
          return reply({ type: 'tapped', id: m.id, tapped: { ok } });
        }
        case 'take': {
          const t = player!.take(m.name, m.from, m.to);
          return scope.postMessage(
            { type: 'took', id: m.id, take: t } satisfies FromWorker,
            t.channels.map((c) => c.buffer as ArrayBuffer),
          );
        }
        case 'probe':
          probing = m.on;
          player!.probe(m.on);
          return reply({ type: 'probed', id: m.id, on: m.on });
        case 'stats': {
          const s = player!.stats();
          return reply({
            type: 'stats',
            id: m.id,
            stats: {
              rendered: player!.position,
              played: clock?.frame ?? 0,
              late,
              clock,
              worstMs: worst,
              meanMs: blocks ? total / blocks : 0,
              compiles: s.compiles,
              builtWhilePlaying: s.builtWhilePlaying,
              inputLate: s.inputLate,
              laidLate: s.laidLate,
            },
          });
        }
      }
    } catch (e) {
      reply({ type: 'error', id: 'id' in m ? m.id : -1, message: e instanceof Error ? e.message : String(e) });
    }
  });
}
