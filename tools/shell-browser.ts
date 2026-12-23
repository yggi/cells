// The host shell in a real browser (decision 124, #1080): Chromium, headless, through Playwright (installed on the machine,
// not a dependency). Not in verify: a measurement, run by hand and quoted on the pull request.
//
//   node --experimental-transform-types --no-warnings --import ./tools/node-ts.mjs tools/shell-browser.ts \
//     [--piece <example>] [--seconds 5] [--live 300] [--live-piece musicbox] [--ring 3072] [--chunk 512] [--hands] [--fallback] [--taps]
//     [--onsets 20] [--input 30] [--cards]
//
// 1. Offline: an OfflineAudioContext plays `--piece` through the shell (worker, ring, worklet) for `--seconds`; what it
//    renders is compared with the player's own render (expected: the same, to the bit) and with `pieceAudio` (the
//    issue's bar: within −100 dB).
// 2. Live: a realtime AudioContext plays `--live-piece` for `--live` seconds; the late quanta (silence because no block
//    had come), the worker's worst and mean block, and how long after a set it is heard (the ring, measured against the
//    worklet's clock) are reported, for a ring `--ring` frames deep; `--fallback` plays it through the fallback instead.
//    With `--hands` (decision 129, #1104) it plays an instrument with 16 keys held for the whole run instead, one let go
//    and another pressed every 50 ms, and measures how long after a press it is heard, as a set's is.
//    With `--taps` (decision 133, #1157) the shell renders voices and taps the mix (a waveform of 2048 frames and a
//    spectrum of 8192, as Cell studio's wheels read them) and every voice (levels), and a page's animation frame asks
//    `heard()`: the readings a second it got, and how far behind what is heard the reading it got ended.
// 3. With `--onsets <seconds>` (#1161), a realtime context plays notes apart through the shell, probed, into a worklet
//    that hears its output: each onset's `time` against the context's frame where its sound first reaches the output
//    after silence (expected: within a render quantum, 128 frames); then a part of 256 notes a second, every onset
//    counted. `--live 0` skips 2.
// 4. With `--input <seconds>` (decision 118, #1060), a realtime context plays clicks apart (one frame at 1, every 200 ms)
//    into a live input of the shell, which plays it through a voice alone and through a tape head at its least distance
//    (`at=.001`), into a worklet that hears the output: each click's frame against the frame it is first heard at after
//    silence (expected: the ring's depth, `latency`, and a frame), with the late quanta and the input's frames heard late.
// 5. With `--cards` (decision 149, #1284), an OfflineAudioContext of 18 channels plays a piece of 8 sound cards through the
//    shell, the mix and each card's node on a pair of channels each: compared with the player's own render (expected: the
//    same, to the bit); with `--fallback`, on a realtime context, each node's peak alone.
//
// It serves dist/ (the shell as a host receives it) from localhost, which a browser counts as secure (a worklet needs it).
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { createPlayer } from '../src/engine/player';
import { pieceAudio } from '../src/engine/audioexport';
import { compileSource } from '../src/engine/compile';
import { codeShifts } from '../src/engine/program';
import { EXAMPLES, type ExampleKey } from '../src/engine/examples';
import { resolveSeed } from '../src/repository/library';

const arg = (name: string, fallback: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1]! : fallback;
};
const PIECE = arg('piece', 'musicbox') as ExampleKey;
const SECONDS = Number(arg('seconds', '5'));
const LIVE = Number(arg('live', '300'));
const LIVE_PIECE = arg('live-piece', 'musicbox') as ExampleKey;
const RING = Number(arg('ring', '3072'));
const CHUNK = Number(arg('chunk', '512'));
const WORKLET = !process.argv.includes('--fallback');
const HANDS = process.argv.includes('--hands');
const TAPS = process.argv.includes('--taps');
const ONSETS = Number(arg('onsets', '0'));
const INPUT = Number(arg('input', '0'));
/** A live input through a voice alone, and through a tape head at its least distance, each at its own time. */
const INPUT_PIECES = {
  voice: '&ep s=input(mic)\n&out map=sample postgain=1 [&ep]',
  head: '&ep s=input(mic)\n&m [&ep]\n&t write=&m length=0\n&h read=&t at=.001\n&out map=sample postgain=1 [&h]',
};
/** Notes apart, each ringing out before the next, for the onsets' timing; and a dense part, for their count. */
const APART_PIECE = `&a s=square loop=A3\n&n step=4 0 ~ 7 ~\n&out map=sample [&n * &a * .5]`;
const DENSE_PIECE = `&tempo step=free(60bpm, 30..200)\n&k s=white\n&n step=256 0\n&out map=sample [&n * &k * .3]`;
/** An instrument for hands: a saw through a filter and a level that move by envelopes, into the room, under a quiet beat. */
const KEYS_PIECE = `&v s=saw loop=C4 lpf=300..3000 * &(map=adsr .01 .2 .5 .3) lpq=3 room=.2 env=&(map=adsr .01 .1 .7 .2)
&hat s=white hpf=8000 env=&(map=adsr 0 .03 0 .02)
&n step=8 ~
&h step=8 0
&out map=sample postgain=1 [&n * &v * .15, &h * &hat * .1]`;
const RATE = 48000;

const PAGE = `<!doctype html><meta charset="utf-8"><title>shell</title><script type="module">
import { createLivePlayer } from '/dist/web/index.js';
window.shell = { createLivePlayer };
window.ready = true;
</script>`;
const WORKER = `import { serve } from '/dist/web/worker.js';
import { resolveSeed } from '/dist/repository/library.js';
serve(self, { resolve: resolveSeed });`;

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const send = (type: string, body: string | Buffer) => (res.writeHead(200, { 'content-type': type }), res.end(body));
  if (url.pathname === '/') return send('text/html', PAGE);
  if (url.pathname === '/worker.js') return send('text/javascript', WORKER);
  const path = normalize(join(process.cwd(), url.pathname));
  if (!path.startsWith(join(process.cwd(), 'dist'))) return (res.writeHead(404), res.end());
  try {
    send(extname(path) === '.js' ? 'text/javascript' : 'application/octet-stream', readFileSync(path));
  } catch {
    (res.writeHead(404), res.end());
  }
});
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
const port = (server.address() as { port: number }).port;

/** What the harness needs of Playwright's page (the machine's Playwright: not a dependency, so not its types). */
interface Page {
  on(event: 'console', listener: (m: { text(): string }) => void): void;
  on(event: 'pageerror', listener: (e: Error) => void): void;
  goto(url: string): Promise<unknown>;
  waitForFunction(f: () => unknown): Promise<unknown>;
  evaluate<R, A>(f: (arg: A) => Promise<R>, arg: A): Promise<R>;
}
interface Browser {
  newPage(): Promise<Page>;
  close(): Promise<void>;
}
// (by a name knip doesn't read as a dependency)
const name = 'playwright';
const { chromium } = createRequire(import.meta.url)(name) as { chromium: { launch(o: { args: string[] }): Promise<Browser> } };
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
page.on('console', (m) => console.log('page:', m.text()));
page.on('pageerror', (e) => console.log('page error:', e.message));
await page.goto(`http://localhost:${port}/`);
await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready);

const dB = (a: Float32Array, b: Float32Array, n: number) => {
  let worst = 0;
  let peak = 0;
  for (let i = 0; i < n; i++) ((worst = Math.max(worst, Math.abs(a[i]! - b[i]!))), (peak = Math.max(peak, Math.abs(a[i]!), Math.abs(b[i]!))));
  return worst === 0 ? -Infinity : 20 * Math.log10(worst / peak);
};

// 1. offline
{
  const code = EXAMPLES[PIECE].source;
  const frames = Math.round(SECONDS * RATE);
  const got = await page.evaluate(
    async ({ code, frames, rate }) => {
      const w = window as unknown as {
        shell: { createLivePlayer: (o: unknown) => Promise<{ load(c: string): Promise<{ ok: boolean }>; stats(): Promise<{ rendered: number; late: number }> }> };
      };
      const context = new OfflineAudioContext(2, frames, rate);
      const shell = await w.shell.createLivePlayer({ worker: new Worker('/worker.js', { type: 'module' }), context, ring: frames + 512 });
      const loaded = await shell.load(code);
      // (the whole ring rendered and sent before the context starts: offline, nothing waits for the worker)
      while ((await shell.stats()).rendered < frames) await new Promise((r) => setTimeout(r, 50));
      await new Promise((r) => setTimeout(r, 300));
      const buffer = await context.startRendering();
      return { ok: loaded.ok, left: Array.from(buffer.getChannelData(0)), right: Array.from(buffer.getChannelData(1)) };
    },
    { code, frames, rate: RATE },
  );
  const left = Float32Array.from(got.left);
  const right = Float32Array.from(got.right);
  const player = createPlayer({ sampleRate: RATE, compile: { resolve: resolveSeed } });
  player.load(code);
  const mine = player.render(frames).mix;
  const r = compileSource(code, undefined, { resolve: resolveSeed });
  const whole = pieceAudio(r, codeShifts(r), { sampleRate: RATE }).mix;
  const n = Math.min(frames, whole[0].length);
  let differ = 0;
  for (let i = 0; i < frames; i++) if (left[i] !== mine[0][i] || right[i] !== mine[1][i]) differ++;
  console.log(`offline ${PIECE}, ${SECONDS} s: loaded ${got.ok}; frames unlike the player's render: ${differ} of ${frames}`);
  console.log(`  against pieceAudio: left ${dB(left, whole[0], n).toFixed(1)} dB, right ${dB(right, whole[1], n).toFixed(1)} dB`);
}

// 5. each sound card on a node of its own
if (process.argv.includes('--cards')) {
  const count = 8;
  const code = `&n step=8 0 3 7 ~\n&v s=saw loop=C3 env=&(map=adsr .01 .1 .5 .1)\n${Array.from({ length: count }, (_, i) => `&band${i} bpf=${100 * 2 ** i} bpq=2 room=.1 [&n * &v]\n&out${i} map=sample [&band${i}]`).join('\n')}`;
  const frames = 2 * RATE;
  const got = await page.evaluate(
    async ({ code, frames, rate, count, worklet }) => {
      type Shell = {
        node: AudioNode;
        cards: AudioNode[];
        load(c: string): Promise<{ ok: boolean; cards?: string[] }>;
        stats(): Promise<{ rendered: number }>;
        close(): Promise<void>;
      };
      const w = window as unknown as { shell: { createLivePlayer: (o: unknown) => Promise<Shell> } };
      const start = (context: BaseAudioContext, ring: number) =>
        w.shell.createLivePlayer({ worker: new Worker('/worker.js', { type: 'module' }), context, ring, cards: count, destination: null, worklet });
      if (!worklet) {
        const context = new AudioContext({ sampleRate: rate });
        const shell = await start(context, 8192);
        const loaded = await shell.load(code);
        const meters = [shell.node, ...shell.cards].map((n) => {
          const a = context.createAnalyser();
          n.connect(a).connect(context.destination);
          return a;
        });
        const peaks = meters.map(() => 0);
        for (let i = 0; i < 40; i++) {
          await new Promise((r) => setTimeout(r, 40));
          for (const [k, a] of meters.entries()) {
            const x = new Float32Array(a.fftSize);
            a.getFloatTimeDomainData(x);
            peaks[k] = Math.max(peaks[k]!, ...x.map(Math.abs));
          }
        }
        await shell.close();
        return { cards: loaded.cards, peaks, channels: [] };
      }
      const context = new OfflineAudioContext(2 * (1 + count), frames, rate);
      const shell = await start(context, frames + 512);
      const loaded = await shell.load(code);
      const merge = context.createChannelMerger(2 * (1 + count));
      merge.channelInterpretation = 'discrete';
      for (const [k, n] of [shell.node, ...shell.cards].entries()) {
        const split = context.createChannelSplitter(2);
        n.connect(split);
        for (const c of [0, 1]) split.connect(merge, c, 2 * k + c);
      }
      merge.connect(context.destination);
      while ((await shell.stats()).rendered < frames) await new Promise((r) => setTimeout(r, 50));
      await new Promise((r) => setTimeout(r, 300));
      const buffer = await context.startRendering();
      return { cards: loaded.cards, peaks: [], channels: Array.from({ length: buffer.numberOfChannels }, (_, c) => Array.from(buffer.getChannelData(c))) };
    },
    { code, frames, rate: RATE, count, worklet: WORKLET },
  );
  const player = createPlayer({ sampleRate: RATE, cards: count });
  player.load(code);
  const mine = player.render(frames);
  const want = [mine.mix, ...mine.cards!].flat();
  if (WORKLET)
    console.log(
      `cards ${got.cards?.join(' ')}: samples unlike the player's, a channel: ${want.map((x, c) => x.reduce((n, v, i) => n + (v === got.channels[c]![i] ? 0 : 1), 0)).join(' ')} of ${frames}`,
    );
  else console.log(`cards ${got.cards?.join(' ')} through the fallback: the mix's peak and each card's: ${got.peaks.map((x) => x.toFixed(3)).join(' ')}`);
}

// 2. live
if (LIVE > 0) {
  const code = HANDS ? KEYS_PIECE : EXAMPLES[LIVE_PIECE].source;
  // (the voices to tap: a stem each, as the player renders them)
  const voices = (() => {
    if (!TAPS) return [];
    const p = createPlayer({ sampleRate: RATE, tracks: 'voices', compile: { resolve: resolveSeed } });
    p.load(code);
    return [...p.render(RATE).stems.keys()];
  })();
  const got = await page.evaluate(
    async ({ code, seconds, ring, chunk, worklet, hands, voices, taps }) => {
      type Stats = { rendered: number; played: number; late: number; clock: { frame: number; context: number } | null; worstMs: number; meanMs: number };
      type Shell = {
        context: AudioContext;
        latency: number;
        fallback: string | null;
        load(c: string): Promise<{ ok: boolean }>;
        set(f: number, v: number): Promise<{ ok: boolean; frame: number }>;
        press(voice: string, key?: number, velocity?: number): Promise<{ ok: boolean; frame: number | null }>;
        release(voice: string, key?: number): Promise<{ ok: boolean; frame: number }>;
        stats(): Promise<Stats>;
        tap(source: string, ask?: object): Promise<{ ok: boolean; why?: string }>;
        heard(): { frame: number; readings: unknown[] } | null;
        close(): Promise<void>;
      };
      const w = window as unknown as { shell: { createLivePlayer: (o: unknown) => Promise<Shell> } };
      const shell = await w.shell.createLivePlayer({ worker: new Worker('/worker.js', { type: 'module' }), ring, chunk, worklet, ...(taps ? { voices: true } : {}) });
      await shell.context.resume();
      const tapped = taps ? await Promise.all([shell.tap('mix', { wave: 2048, spectrum: 8192, smoothing: 0.5 }), ...voices.map((v) => shell.tap(`voice:${v}`))]) : [];
      const loaded = await shell.load(code);
      // (a page's animation frame asking what is heard: each new reading, and how far behind what is heard it ended)
      const readings: { t: number; behind: number; sources: number }[] = [];
      let last = -1;
      let drawing = taps;
      const draw = async () => {
        if (!drawing) return;
        const h = shell.heard();
        if (h && h.frame !== last) {
          last = h.frame;
          const s = await shell.stats();
          const now = s.clock ? s.clock.frame + (shell.context.currentTime - shell.context.outputLatency) * shell.context.sampleRate - s.clock.context : 0;
          readings.push({ t: performance.now(), behind: (now - h.frame) / shell.context.sampleRate, sources: h.readings.length });
        }
        requestAnimationFrame(() => void draw());
      };
      void draw();
      // (hands: 16 keys held, one let go and another pressed every 50 ms, a texture over two octaves)
      const held: number[] = [];
      let k = 0;
      const keys = hands
        ? setInterval(() => {
            if (held.length >= 16) void shell.release('v', held.shift());
            const key = (k++ * 7) % 24;
            if (held.includes(key)) return;
            held.push(key);
            void shell.press('v', key, 0.6);
          }, 50)
        : null;
      await new Promise((r) => setTimeout(r, 2000));
      // how far ahead of what is heard a set (or a press) lands: its frame against the worklet's clock, read now
      const ahead: number[] = [];
      for (let i = 0; i < 20; i++) {
        const t0 = performance.now();
        const moved = hands ? await shell.press('v', 30, 0.5).then((p) => ({ frame: p.frame ?? 0 })) : await shell.set(0, 0.5);
        if (hands) void shell.release('v', 30);
        const ms = performance.now() - t0;
        const s = await shell.stats();
        const now = s.clock ? s.clock.frame + (shell.context.currentTime * shell.context.sampleRate - s.clock.context) : 0;
        ahead.push((moved.frame - now) / shell.context.sampleRate + ms / 1000);
        await new Promise((r) => setTimeout(r, 100));
      }
      const start = await shell.stats();
      await new Promise((r) => setTimeout(r, seconds * 1000 - 4000));
      const end = await shell.stats();
      if (keys) clearInterval(keys);
      drawing = false;
      const out = {
        tapped: tapped.every((t) => t.ok),
        readings,
        ok: loaded.ok,
        fallback: shell.fallback,
        rate: shell.context.sampleRate,
        ring: shell.latency,
        base: shell.context.baseLatency,
        output: shell.context.outputLatency,
        ahead,
        start,
        end,
        clock: shell.context.currentTime,
      };
      await shell.close();
      return out;
    },
    { code, seconds: LIVE, ring: RING, chunk: CHUNK, worklet: WORKLET, hands: HANDS, voices, taps: TAPS },
  );
  const ms = (s: number) => (s * 1000).toFixed(1);
  const ahead = [...got.ahead].sort((a, b) => a - b);
  console.log(
    `live ${HANDS ? '16 keys held' : LIVE_PIECE}, ${LIVE} s at ${got.rate} Hz: loaded ${got.ok}${got.fallback ? ` (${got.fallback})` : ''}; context ran ${got.clock.toFixed(1)} s`,
  );
  console.log(`  ring ${ms(got.ring)} ms in blocks of ${CHUNK}; context base ${ms(got.base)} ms, output ${ms(got.output)} ms`);
  console.log(
    `  a ${HANDS ? 'press' : 'set'} heard after (ring, measured): median ${ms(ahead[ahead.length >> 1]!)} ms, worst ${ms(ahead.at(-1)!)} ms; plus the output's ${ms(got.output)} ms`,
  );
  console.log(
    `  late quanta: ${got.end.late} (of ${Math.round(got.end.played / 128)} played); worker's block: worst ${got.end.worstMs.toFixed(2)} ms, mean ${got.end.meanMs.toFixed(3)} ms`,
  );
  console.log(`  rendered ahead of played at the end: ${ms((got.end.rendered - got.end.played) / got.rate)} ms`);
  if (TAPS) {
    const r = got.readings;
    const span = r.length > 1 ? (r.at(-1)!.t - r[0]!.t) / 1000 : 0;
    const behind = r.map((x) => x.behind).sort((a, b) => a - b);
    console.log(`  taps: the mix and ${voices.length} voices, opened ${got.tapped}; ${r.length} readings heard, ${(r.length / Math.max(span, 1e-9)).toFixed(1)} a second`);
    if (behind.length)
      console.log(
        `  a reading heard ended behind what is heard by: least ${ms(behind[0]!)} ms, median ${ms(behind[behind.length >> 1]!)} ms, most ${ms(behind.at(-1)!)} ms (a period is ${ms(Math.ceil(got.rate / 30) / got.rate)} ms)`,
      );
  }
}

// 3. onsets
if (ONSETS > 0) {
  const got = await page.evaluate(
    async ({ apart, dense, seconds, ring, chunk, worklet }) => {
      type Onset = { frame: number; time: number; voice: string };
      type Shell = {
        context: AudioContext;
        fallback: string | null;
        load(c: string, at?: number): Promise<{ ok: boolean; at: number | null }>;
        onsets(): Onset[];
        close(): Promise<void>;
      };
      const w = window as unknown as { shell: { createLivePlayer: (o: unknown) => Promise<Shell> } };
      const context = new AudioContext({ latencyHint: 'interactive' });
      // (a worklet that hears the shell's output: the context's frame of each sound that follows 64 frames of silence)
      const ear = `class Ear extends AudioWorkletProcessor {
        constructor() { super(); this.quiet = 64; }
        process(inputs) {
          const x = inputs[0] && inputs[0][0];
          if (!x) return true;
          for (let i = 0; i < x.length; i++) {
            if (x[i] === 0) this.quiet++;
            else { if (this.quiet >= 64) this.port.postMessage(currentFrame + i); this.quiet = 0; }
          }
          return true;
        }
      }
      registerProcessor('ear', Ear);`;
      await context.audioWorklet.addModule(URL.createObjectURL(new Blob([ear], { type: 'text/javascript' })));
      const node = new AudioWorkletNode(context, 'ear', { numberOfInputs: 1, numberOfOutputs: 0 });
      const sounds: number[] = [];
      node.port.onmessage = (e) => sounds.push(e.data as number);
      const shell = await w.shell.createLivePlayer({ worker: new Worker('/worker.js', { type: 'module' }), context, destination: node, ring, chunk, worklet, probe: true });
      await context.resume();
      const one = await shell.load(apart);
      await new Promise((r) => setTimeout(r, seconds * 1000));
      const timed = shell.onsets();
      const two = await shell.load(dense);
      const from = two.at ?? 0;
      await new Promise((r) => setTimeout(r, 5000));
      const counted = shell.onsets().filter((o) => o.voice === 'k' && o.frame >= from * context.sampleRate);
      const out = { ok: one.ok && two.ok, fallback: shell.fallback, rate: context.sampleRate, timed, sounds, counted: counted.map((o) => o.time) };
      await shell.close();
      await context.close();
      return out;
    },
    { apart: APART_PIECE, dense: DENSE_PIECE, seconds: ONSETS, ring: RING, chunk: CHUNK, worklet: WORKLET },
  );
  // (each onset against the first sound heard at or after a quantum before it)
  const off = got.timed.map((o) => {
    const f = o.time * got.rate;
    const heard = got.sounds.find((s) => s >= f - 128);
    return heard === undefined ? null : heard - f;
  });
  const found = off.filter((x): x is number => x !== null).sort((a, b) => a - b);
  console.log(`onsets, ${ONSETS} s of notes apart at ${got.rate} Hz: loaded ${got.ok}${got.fallback ? ` (${got.fallback})` : ''}`);
  console.log(`  ${got.timed.length} onsets, ${got.sounds.length} sounds heard after silence, ${found.length} paired`);
  if (found.length) console.log(`  heard minus onset, frames: least ${found[0]}, median ${found[found.length >> 1]}, most ${found.at(-1)} (a render quantum is 128)`);
  const c = got.counted;
  const span = c.length > 1 ? c.at(-1)! - c[0]! : 0;
  const steps = c.slice(1).map((t, i) => Math.round((t - c[i]!) * got.rate));
  console.log(
    `  the dense part: ${c.length} onsets heard over ${span.toFixed(2)} s, ${((c.length - 1) / Math.max(span, 1e-9)).toFixed(1)} a second; frames between: least ${Math.min(...steps)}, most ${Math.max(...steps)} (${(got.rate / 256).toFixed(1)} written)`,
  );
}

// 4. a live input
if (INPUT > 0) {
  for (const [what, code] of Object.entries(INPUT_PIECES)) {
    const got = await page.evaluate(
      async ({ code, seconds, ring, chunk, worklet }) => {
        type Shell = {
          context: AudioContext;
          fallback: string | null;
          latency: number;
          connect(input: string, source: AudioNode): void;
          load(c: string): Promise<{ ok: boolean }>;
          stats(): Promise<{ late: number; inputLate: number; played: number }>;
          close(): Promise<void>;
        };
        const w = window as unknown as { shell: { createLivePlayer: (o: unknown) => Promise<Shell> } };
        const context = new AudioContext({ latencyHint: 'interactive' });
        // (a click every 200 ms, its context frame said; an ear: the context's frame of each sound after 64 frames of silence)
        const both = `class Click extends AudioWorkletProcessor {
          constructor() { super(); this.next = currentFrame + 9600; }
          process(_, outputs) {
            const x = outputs[0][0];
            for (let i = 0; i < x.length; i++) if (currentFrame + i === this.next) { x[i] = 1; this.port.postMessage(this.next); this.next += 9600; }
            return true;
          }
        }
        class Ear extends AudioWorkletProcessor {
          constructor() { super(); this.quiet = 64; }
          process(inputs) {
            const x = inputs[0] && inputs[0][0];
            if (!x) return true;
            for (let i = 0; i < x.length; i++) {
              if (Math.abs(x[i]) < 1e-6) this.quiet++;
              else { if (this.quiet >= 64) this.port.postMessage(currentFrame + i); this.quiet = 0; }
            }
            return true;
          }
        }
        registerProcessor('click', Click);
        registerProcessor('ear', Ear);`;
        await context.audioWorklet.addModule(URL.createObjectURL(new Blob([both], { type: 'text/javascript' })));
        const ear = new AudioWorkletNode(context, 'ear', { numberOfInputs: 1, numberOfOutputs: 0 });
        const heard: number[] = [];
        ear.port.onmessage = (e) => heard.push(e.data as number);
        const click = new AudioWorkletNode(context, 'click', { numberOfInputs: 0, outputChannelCount: [1] });
        const clicked: number[] = [];
        click.port.onmessage = (e) => clicked.push(e.data as number);
        const shell = await w.shell.createLivePlayer({ worker: new Worker('/worker.js', { type: 'module' }), context, destination: ear, ring, chunk, worklet, inputs: ['mic'] });
        shell.connect('mic', click);
        await context.resume();
        const loaded = await shell.load(code);
        await new Promise((r) => setTimeout(r, seconds * 1000));
        const stats = await shell.stats();
        const out = { ok: loaded.ok, fallback: shell.fallback, latency: shell.latency, rate: context.sampleRate, clicked, heard, stats };
        await shell.close();
        await context.close();
        return out;
      },
      { code, seconds: INPUT, ring: RING, chunk: CHUNK, worklet: WORKLET },
    );
    // (each click against the first sound heard after it: those before the piece began aren't heard)
    const after = got.clicked
      .map((c) => {
        const h = got.heard.find((x) => x >= c);
        return h === undefined || h - c > got.rate ? null : h - c;
      })
      .filter((x): x is number => x !== null)
      .sort((a, b) => a - b);
    const ms = (f: number) => ((f / got.rate) * 1000).toFixed(1);
    console.log(
      `input, ${INPUT} s through ${what === 'voice' ? 'a voice alone' : 'a tape head at .001'} at ${got.rate} Hz: loaded ${got.ok}${got.fallback ? ` (${got.fallback})` : ''}`,
    );
    console.log(`  ${got.clicked.length} clicks, ${after.length} heard; the shell's latency ${(got.latency * 1000).toFixed(1)} ms`);
    if (after.length)
      console.log(
        `  heard after its click: least ${ms(after[0]!)} ms, median ${ms(after[after.length >> 1]!)} ms, most ${ms(after.at(-1)!)} ms (frames: ${after[0]}, ${after.at(-1)})`,
      );
    console.log(`  late quanta: ${got.stats.late} of ${Math.round(got.stats.played / 128)}; the input's frames heard late: ${got.stats.inputLate}`);
  }
}

await browser.close();
server.close();
