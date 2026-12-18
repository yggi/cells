// @ts-check
/**
 * The Android latency page (#1091, rung 3 of #1074): one tap runs decision 124's measurement of the host shell on the phone
 * it is opened on, and writes the report to paste on the issue (`report.js`).
 *
 * 1. Speaker to microphone: a click started on the context now, and a key pressed into the shell now at each ring, each
 *    timed from the call to the frame a worklet on the microphone first hears it.
 * 2. The ring at each depth (40 and 80 ms where not asked otherwise) plays a piece for `minutes` with the screen on (a wake
 *    lock holds it), and with `screenoff` asked, then again with the screen off: a chime asks for the power button, and
 *    the page waits until it is hidden. Not asked by default: on a Pixel 9 the shell slows, crackles and stops with the
 *    screen off until it is turned on again (#1091), so a run measures the screen on alone. The shell's late quanta, the worker's block, and how long after a set it is heard are read as it plays.
 *
 * It serves itself from the repository as it is (`../../dist/`), so any static host over HTTPS runs it, and localhost
 * (`tools/latency.ts`). The query: `minutes` (10), `rings` in ms (`40,80`), `piece` (`electroswing`), `nomic` (no
 * microphone), `screenoff` (the screen-off phases too), `auto` (no waiting for the screen: the headless check).
 */
import { formatReport } from './report.js';

/** @typedef {import('./report.js').Run} Run @typedef {import('./report.js').Phase} Phase */
/** @typedef {import('../../types/web/index').LivePlayer} LivePlayer @typedef {import('../../types/web/index').ShellStats} Stats */

// (by names tsc doesn't follow: the page loads dist/ as a host would; its types are types/web/'s)
const SHELL = '../../dist/web/index.js';
const EXAMPLES = '../../dist/engine/examples.js';
/** @type {typeof import('../../types/web/index')} */
const shell = await import(SHELL);
/** @type {{ EXAMPLES: Record<string, { source: string }> }} */
const examples = await import(EXAMPLES);

const query = new URLSearchParams(location.search);
const MINUTES = Number(query.get('minutes') ?? 10);
const RINGS_MS = (query.get('rings') ?? '40,80').split(',').map(Number);
const PIECE = query.get('piece') ?? 'electroswing';
const MIC = !query.has('nomic');
/** @type {('on' | 'off')[]} */
const SCREENS = query.has('screenoff') ? ['on', 'off'] : ['on'];
const AUTO = query.has('auto');
const CHUNK = 512;
const SETS = 20;
/** Seconds between readings of the shell's stats (a hidden page's timers may stretch it). */
const READ_EVERY = 10;
const CLICKS = 10;
/** A key to press for the speaker-to-microphone click: a short square, nothing else sounding. */
const CLICK_PIECE = `&v s=square loop=C6 env=&(map=adsr 0 .02 0 .01)\n&n step=8 ~\n&out map=sample [&n * &v * .5]`;
const STORE = 'cells-latency-run';
/** The ring the worklet keeps: whole blocks, at least the frames asked (`processor.ts`). */
const blocks = (/** @type {number} */ frames) => Math.ceil(frames / CHUNK) * CHUNK;
/** @param {{ ring: number; context: AudioContext }} sh */
const ringMs = (sh) => (blocks(sh.ring) / sh.context.sampleRate) * 1000;

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const area = () => /** @type {HTMLTextAreaElement} */ ($('report'));
const say = (/** @type {string} */ text) => ($('step').textContent = text);
const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

/** The page's hidden time, summed as it changes. */
let hiddenSince = document.hidden ? performance.now() : -1;
let hiddenTotal = 0;
const hiddenSeconds = () => (hiddenTotal + (hiddenSince >= 0 ? performance.now() - hiddenSince : 0)) / 1000;
/** @type {(() => void)[]} */
let onHidden = [];
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hiddenSince = performance.now();
    for (const f of onHidden) f();
    onHidden = [];
  } else {
    if (hiddenSince >= 0) hiddenTotal += performance.now() - hiddenSince;
    hiddenSince = -1;
    void lock();
  }
});

/** @type {WakeLockSentinel | null} */
let wake = null;
let wanted = false;
async function lock() {
  if (!wanted || !('wakeLock' in navigator)) return;
  try {
    wake = await navigator.wakeLock.request('screen');
  } catch {}
}
async function unlock() {
  wanted = false;
  await wake?.release().catch(() => {});
  wake = null;
}

/** Three rising tones (`up`) or falling: what the page asks or says while the screen may be off. */
async function chime(/** @type {AudioContext} */ context, up = true) {
  const was = context.state;
  await context.resume();
  const t = context.currentTime + 0.05;
  [0, 1, 2].forEach((i) => {
    const o = new OscillatorNode(context, { frequency: 660 * 2 ** ((up ? i : 2 - i) * (4 / 12)) });
    const g = new GainNode(context, { gain: 0 });
    g.gain.setValueAtTime(0, t + i * 0.25);
    g.gain.linearRampToValueAtTime(0.3, t + i * 0.25 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.25 + 0.22);
    o.connect(g).connect(context.destination);
    o.start(t + i * 0.25);
    o.stop(t + i * 0.25 + 0.25);
  });
  await sleep(900);
  if (was === 'suspended') await context.suspend();
}

async function device() {
  /** @type {Record<string, string | number | undefined>} */
  const d = { ua: navigator.userAgent, cores: navigator.hardwareConcurrency };
  const data = /** @type {any} */ (navigator).userAgentData;
  if (data?.getHighEntropyValues) {
    try {
      const v = await data.getHighEntropyValues(['model', 'platformVersion', 'fullVersionList']);
      d.model = v.model || undefined;
      d.platform = v.platform;
      d.platformVersion = v.platformVersion;
      const chrome = (v.fullVersionList ?? []).find((/** @type {{ brand: string }} */ b) => /Chrome/.test(b.brand));
      d.browser = chrome ? `${chrome.brand} ${chrome.version}` : undefined;
    } catch {}
  }
  return d;
}

/** A worklet on the microphone: the context's frame of each sound over `threshold` after 0.15 s under it, and peaks. */
const EAR = `class Ear extends AudioWorkletProcessor {
  constructor() { super(); this.threshold = 1; this.quiet = 1e9; this.peak = 0; this.n = 0;
    this.port.onmessage = (e) => { this.threshold = e.data; }; }
  process(inputs) {
    const x = inputs[0] && inputs[0][0];
    if (!x) return true;
    for (let i = 0; i < x.length; i++) {
      const a = Math.abs(x[i]);
      if (a > this.peak) this.peak = a;
      if (a >= this.threshold) { if (this.quiet >= sampleRate * 0.15) this.port.postMessage({ onset: currentFrame + i }); this.quiet = 0; }
      else this.quiet++;
    }
    if ((this.n += x.length) >= 4800) { this.port.postMessage({ peak: this.peak }); this.peak = 0; this.n = 0; }
    return true;
  }
}
registerProcessor('cells-latency-ear', Ear);`;

/**
 * Listen on the microphone in each context: a function that waits for the first onset at or after a second of a context.
 * @param {AudioContext[]} contexts @param {MediaStream} stream
 */
async function ears(contexts, stream) {
  const url = URL.createObjectURL(new Blob([EAR], { type: 'text/javascript' }));
  const made = [];
  for (const context of contexts) {
    await context.audioWorklet.addModule(url);
    const node = new AudioWorkletNode(context, 'cells-latency-ear', { numberOfInputs: 1, numberOfOutputs: 0 });
    const source = new MediaStreamAudioSourceNode(context, { mediaStream: stream });
    source.connect(node);
    /** @type {number[]} */
    const onsets = [];
    /** @type {number[]} */
    const peaks = [];
    node.port.onmessage = (e) => (e.data.onset !== undefined ? onsets.push(e.data.onset / context.sampleRate) : peaks.push(e.data.peak));
    made.push({ context, node, source, onsets, peaks });
  }
  URL.revokeObjectURL(url);
  return made;
}

/** @param {{ onsets: number[] }} ear @param {number} after */
async function heard(ear, after) {
  for (let i = 0; i < 20; i++) {
    const t = ear.onsets.find((x) => x >= after);
    if (t !== undefined) return t;
    await sleep(50);
  }
  return null;
}

/**
 * Speaker to microphone, before the ring is measured: the noise floor for a second, then `CLICKS` clicks started on the
 * context, then `CLICKS` keys pressed into each shell.
 * @param {{ ring: number; context: AudioContext; player: LivePlayer }[]} shells
 * @returns {Promise<import('./report.js').Loopback>}
 */
async function loopback(shells) {
  /** @type {MediaStream} */
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  } catch (e) {
    return { ok: false, why: `no microphone: ${e instanceof Error ? e.message : String(e)}`, baselineMs: [], rings: [] };
  }
  const track = stream.getAudioTracks()[0];
  const inputLatency = /** @type {any} */ (track?.getSettings())?.latency;
  const contexts = shells.map((s) => s.context);
  for (const c of contexts) await c.resume();
  const listening = await ears(contexts, stream);
  say('Listening to the room for a second: keep it quiet.');
  await sleep(1200);
  const noise = Math.max(0, ...listening.flatMap((l) => l.peaks));
  const threshold = Math.min(0.5, Math.max(0.02, noise * 3));
  for (const l of listening) l.node.port.postMessage(threshold);
  await sleep(300);

  const first = listening[0];
  const buffer = new AudioBuffer({ length: 480, sampleRate: first.context.sampleRate });
  const wave = buffer.getChannelData(0);
  for (let i = 0; i < wave.length; i++) wave[i] = (Math.floor(i / 24) % 2 ? -0.8 : 0.8) * (1 - i / wave.length);
  /** @type {number[]} */
  const baselineMs = [];
  for (let i = 0; i < CLICKS; i++) {
    say(`Clicks straight to the speaker: ${i + 1} of ${CLICKS}`);
    const s = new AudioBufferSourceNode(first.context, { buffer });
    s.connect(first.context.destination);
    const t = first.context.currentTime;
    s.start();
    const h = await heard(first, t);
    if (h !== null) baselineMs.push((h - t) * 1000);
    await sleep(500);
  }
  /** @type {import('./report.js').LoopRing[]} */
  const rings = [];
  for (const [k, sh] of shells.entries()) {
    const ear = listening[k];
    await sh.player.load(CLICK_PIECE);
    await sleep(500);
    /** @type {number[]} */
    const clicksMs = [];
    for (let i = 0; i < CLICKS; i++) {
      say(`Keys pressed into the shell, ring ${ringMs(sh).toFixed(0)} ms: ${i + 1} of ${CLICKS}`);
      const t = sh.context.currentTime;
      void sh.player.press('v', 0, 1);
      setTimeout(() => void sh.player.release('v', 0), 60);
      const h = await heard(ear, t);
      if (h !== null) clicksMs.push((h - t) * 1000);
      await sleep(500);
    }
    rings.push({ ringMs: ringMs(sh), clicksMs });
  }
  for (const l of listening) (l.source.disconnect(), l.node.disconnect());
  for (const t of stream.getTracks()) t.stop();
  for (const c of contexts) await c.suspend();
  const ok = baselineMs.length > 0 && rings.some((r) => r.clicksMs.length > 0);
  return {
    ok,
    ...(ok ? {} : { why: `the microphone heard ${baselineMs.length} of ${CLICKS} clicks: turn the volume up, no headphones` }),
    noise,
    threshold,
    inputLatency,
    baselineMs,
    rings,
  };
}

/**
 * Start the piece on a shell whose context runs, and let it settle: counted from 3 s after the load, since the compile's
 * own wait is a load's, not the ring's.
 * @param {LivePlayer} player @param {string} code
 */
async function start(player, code) {
  const loaded = await player.load(code);
  if (!loaded.ok) throw new Error(`the piece did not load: ${JSON.stringify(loaded)}`);
  await sleep(3000);
}

/**
 * One phase: the piece on a shell, read every `READ_EVERY` s for `MINUTES` of the context's time. With the screen on it
 * resumes the context, starts the piece and suspends the context at the end. With the screen off the piece is already
 * playing and the context is left running: a hidden page that falls silent, or resumes a context, is one Chrome on Android
 * may stall or freeze (#1091's first run on a phone stalled there), so the screen-off phases hand over with no gap.
 * @param {{ ring: number; context: AudioContext; player: LivePlayer }} sh @param {'on' | 'off'} screen @param {string} code
 * @param {(p: Phase) => void} progress
 * @returns {Promise<Phase>}
 */
async function phase(sh, screen, code, progress) {
  const { context, player } = sh;
  if (screen === 'on') {
    await context.resume();
    await start(player, code);
  }
  const s0 = await player.stats();
  const t0 = context.currentTime;
  const h0 = hiddenSeconds();
  /** @type {Phase} */
  const p = {
    ring: blocks(sh.ring),
    ringMs: ringMs(sh),
    screen,
    seconds: 0,
    hiddenSeconds: 0,
    played: 0,
    late: 0,
    samples: [],
    worstMs: 0,
    meanMs: 0,
    setsMs: [],
    fallback: player.fallback,
    output: context.outputLatency ?? 0,
    base: context.baseLatency ?? 0,
  };
  /** @param {Stats} s */
  const read = (s) => {
    p.seconds = context.currentTime - t0;
    p.hiddenSeconds = hiddenSeconds() - h0;
    p.played = s.played - s0.played;
    p.late = s.late - s0.late;
    p.worstMs = s.worstMs;
    p.meanMs = s.meanMs;
    p.samples.push({ t: p.seconds, late: p.late, played: p.played, hidden: document.hidden });
    progress(p);
  };
  read(s0);
  if (screen === 'on') {
    // (how far ahead of what is heard a set lands: its frame against the worklet's clock, as tools/shell-browser.ts reads it)
    for (let i = 0; i < SETS; i++) {
      const t = performance.now();
      const moved = await player.set(0, 0.5);
      const ms = performance.now() - t;
      const s = await player.stats();
      if (s.clock) p.setsMs.push(((moved.frame - (s.clock.frame + (context.currentTime * context.sampleRate - s.clock.context))) / context.sampleRate) * 1000 + ms);
      await sleep(100);
    }
  }
  while (context.currentTime - t0 < MINUTES * 60) {
    await sleep(Math.min(READ_EVERY, Math.max(0.05, MINUTES * 60 - (context.currentTime - t0))) * 1000);
    read(await player.stats());
  }
  read(await player.stats());
  if (screen === 'on') await context.suspend();
  return p;
}

const save = (/** @type {Run} */ run) => {
  try {
    localStorage.setItem(STORE, JSON.stringify(run));
  } catch {}
};

function show(/** @type {Run} */ run) {
  const text = formatReport(run);
  area().value = text;
  $('done').hidden = false;
  return text;
}

async function run() {
  $('start').hidden = true;
  $('done').hidden = true;
  const code = examples.EXAMPLES[PIECE]?.source;
  if (!code) throw new Error(`no example called ${PIECE}`);
  // (every context made on the tap, so none is refused for want of a gesture later, with the screen off)
  const shells = [];
  for (const ms of RINGS_MS) {
    const context = new AudioContext({ latencyHint: 'interactive' });
    const ring = Math.max(CHUNK, Math.ceil((ms / 1000) * context.sampleRate));
    const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    const player = await shell.createLivePlayer({ worker, context, ring, chunk: CHUNK });
    shells.push({ ring, context, player });
  }
  const first = shells[0].context;
  await first.resume();
  wanted = true;
  await lock();
  /** @type {Run} */
  const r = {
    started: new Date().toISOString(),
    finished: null,
    page: location.href.replace(/[?#].*$/, ''),
    piece: PIECE,
    minutes: MINUTES,
    device: await device(),
    context: { rate: first.sampleRate, base: first.baseLatency ?? 0, output: first.outputLatency ?? 0 },
    loopback: null,
    phases: [],
    notes: [],
  };
  if (!wake && 'wakeLock' in navigator) r.notes.push('The wake lock was refused: the screen may have turned off on its own during a screen-on phase (see "hidden").');
  if (MIC) r.loopback = await loopback(shells);
  else r.loopback = { ok: false, why: 'asked not to (nomic)', baselineMs: [], rings: [] };
  save(r);
  for (const screen of SCREENS) {
    if (screen === 'off') {
      // (every context running and the first ring playing while the page can still be seen: nothing resumes or falls
      // silent once it is hidden)
      for (const sh of shells) await sh.context.resume();
      await start(shells[0].player, code);
      await unlock();
      if (!AUTO && !document.hidden) {
        say('Now press the power button to turn the screen off. The rest runs with it off; three falling tones say it is done.');
        $('skip').hidden = false;
        await chime(first, true);
        await new Promise((resolve) => {
          onHidden.push(() => resolve(undefined));
          $('skip').onclick = () => (r.notes.push('The screen-off phases were run with the screen on (skipped by hand).'), resolve(undefined));
        });
        $('skip').hidden = true;
      }
    }
    for (const [k, sh] of shells.entries()) {
      // (the next ring sounds before the last one stops)
      if (screen === 'off' && k > 0) (await start(sh.player, code), await shells[k - 1].player.close());
      const label = `ring ${ringMs(sh).toFixed(0)} ms, screen ${screen}`;
      const p = await phase(sh, screen, code, (p) => say(`Playing, ${label}: ${(p.seconds / 60).toFixed(1)} of ${MINUTES} min, ${p.late} late quanta`));
      r.phases.push(p);
      r.context.output = Math.max(r.context.output, p.output);
      save(r);
    }
  }
  r.finished = new Date().toISOString();
  save(r);
  await chime(shells.at(-1)?.context ?? first, false);
  for (const sh of shells) await sh.player.close();
  for (const sh of shells) await sh.context.close();
  say('Done. Copy or share the report, and paste it on #1091.');
  show(r);
  /** @type {any} */ (window).measured = r;
}

$('copy').onclick = async () => {
  const text = area().value;
  await navigator.clipboard.writeText(text).then(
    () => say('Copied.'),
    () => {
      area().select();
      say('Select all and copy by hand.');
    },
  );
};
$('share').onclick = () => {
  const text = area().value;
  if (navigator.share) void navigator.share({ title: 'cells #1091: the shell on Android', text }).catch(() => {});
  else say('This browser has no share sheet: copy instead.');
};
$('start').onclick = () =>
  void run().catch((e) => {
    say(`Stopped: ${e instanceof Error ? e.message : String(e)}`);
    $('start').hidden = false;
    /** @type {any} */ (window).failed = String(e);
  });
$('settings').textContent =
  `${MINUTES} min a phase, rings ${RINGS_MS.join(' and ')} ms, piece ${PIECE}${MIC ? '' : ', no microphone'}${SCREENS.length > 1 ? ', screen on and off' : ', screen on'}: about ${Math.ceil(RINGS_MS.length * SCREENS.length * MINUTES + 1)} min in all.`;
const last = localStorage.getItem(STORE);
if (last) {
  try {
    const was = /** @type {Run} */ (JSON.parse(last));
    show(was);
    say(was.finished ? 'The last run is below. Start again to replace it.' : 'The last run stopped before it finished; what it measured is below.');
  } catch {}
}
/** @type {any} */ (window).ready = true;
