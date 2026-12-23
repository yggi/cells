// The host shell (decision 124, #1080) without a browser: the worker over a real MessageChannel plays what the player
// renders, to the bit; the worklet's source, run against stand-ins for its globals, plays the blocks it is given in order,
// asks for one more per block played, and plays silence, counted, where none has come.
import { MessageChannel, type MessagePort } from 'node:worker_threads';
import { describe, expect, it } from 'vitest';
import { createPlayer } from '../src/engine/player';
import { createTaps, type TapFrame } from '../src/engine/taps';
import { compileSource } from '../src/engine/compile';
import { codeShifts } from '../src/engine/program';
import { plan } from '../src/engine/realize';
import { windowAt } from '../src/engine/schedule';
import { resolveSeed } from '../src/repository/library';
import { PROCESSOR, PROCESSOR_NAME } from './processor';
import type { FromWorker, ShellTapFrame, ToWorklet } from './protocol';
import { serve } from './worker';

const RATE = 48000;
const CHUNK = 512;
const PIECE = `&a s=saw loop=A2 lpf=free(800, 200..5000) lpq=4\n&n step=4 0 3 5 7\n&out map=sample postgain=1 [&n * &a]`;

/** A worker's scope, in-process: what the page sends, the worker hears; what the worker answers, `answers` holds. */
function scope() {
  const listeners: ((e: { data: unknown }) => void)[] = [];
  const answers: FromWorker[] = [];
  return {
    answers,
    scope: {
      postMessage: (m: unknown) => answers.push(m as FromWorker),
      addEventListener: (_: 'message', l: (e: { data: unknown }) => void) => listeners.push(l),
    },
    send: (data: unknown) => listeners.forEach((l) => l({ data })),
    /** The answer to `id`. */
    answer: (id: number) => answers.find((a) => 'id' in a && a.id === id),
    /** The tap readings it sent, in order. */
    taps: () => answers.flatMap((a) => (a.type === 'taps' ? [a.taps] : [])),
  };
}

/** `count` blocks asked for on the worklet's end and received. */
function blocks(port: MessagePort, count: number): Promise<ToWorklet[]> {
  return new Promise((resolve) => {
    const got: ToWorklet[] = [];
    port.on('message', (m: ToWorklet) => {
      got.push(m);
      if (got.length === count) (port.removeAllListeners('message'), resolve(got));
    });
    port.postMessage({ type: 'need', count, frame: 0, context: 0, late: 0 });
  });
}

describe('the worker', () => {
  it('plays what the player renders, block by block, to the bit; a set and a load answer with the frame they hold from', async () => {
    const w = scope();
    serve(w.scope, { resolve: resolveSeed });
    const { port1, port2 } = new MessageChannel();
    w.send({ type: 'init', sampleRate: RATE, chunk: CHUNK, port: port1 });
    w.send({ type: 'load', id: 1, code: PIECE });
    const loaded = w.answer(1);
    expect(loaded?.type === 'loaded' && loaded.loaded.ok).toBe(true);
    const first = await blocks(port2, 40);
    w.send({ type: 'set', id: 2, free: 0, value: 3000 });
    const moved = w.answer(2);
    expect(moved?.type === 'moved' && moved.moved).toEqual({ ok: true, frame: 40 * CHUNK });
    const second = await blocks(port2, 40);

    const reference = createPlayer({ sampleRate: RATE, compile: { resolve: resolveSeed } });
    reference.load(PIECE);
    for (const [i, b] of [...first, ...second].entries()) {
      if (i === 40) reference.set(0, 3000);
      const r = reference.render(CHUNK);
      expect(b.at).toBe(i * CHUNK);
      expect(b.left).toEqual(r.mix[0]);
      expect(b.right).toEqual(r.mix[1]);
    }
    expect(first.some((b) => b.left.some((x) => x !== 0))).toBe(true);

    w.send({ type: 'stats', id: 3 });
    const stats = w.answer(3);
    expect(stats?.type === 'stats' && stats.stats).toMatchObject({ rendered: 80 * CHUNK, compiles: 1, builtWhilePlaying: 0 });
    port1.close();
  });

  it('sends each sound card apart where the shell asks for them, as the player gives them; the load says their names (decision 149)', async () => {
    const two = `${PIECE}\n&booth map=sample [&n * &a * .3]`;
    const w = scope();
    serve(w.scope, { resolve: resolveSeed });
    const { port1, port2 } = new MessageChannel();
    w.send({ type: 'init', sampleRate: RATE, chunk: CHUNK, cards: 3, port: port1 });
    w.send({ type: 'load', id: 1, code: two });
    const loaded = w.answer(1);
    expect(loaded?.type === 'loaded' && loaded.loaded).toMatchObject({ ok: true, cards: ['out', 'booth'] });
    const reference = createPlayer({ sampleRate: RATE, cards: 3, compile: { resolve: resolveSeed } });
    reference.load(two);
    for (const b of await blocks(port2, 20)) {
      const { mix, cards } = reference.render(CHUNK);
      expect([b.left, b.right]).toEqual(mix);
      expect(b.cards).toEqual(cards);
    }
    port1.close();
  });

  it('seeks: a load with `from` answers where it is heard from, and plays as the player seeking does, to the bit (#1140)', async () => {
    const w = scope();
    serve(w.scope, { resolve: resolveSeed });
    const { port1, port2 } = new MessageChannel();
    w.send({ type: 'init', sampleRate: RATE, chunk: CHUNK, port: port1 });
    w.send({ type: 'load', id: 1, code: PIECE, from: 1.5 });
    const loaded = w.answer(1);
    expect(loaded?.type === 'loaded' && loaded.loaded).toMatchObject({ ok: true, at: 0, from: 1.5 });
    const got = await blocks(port2, 20);
    const reference = createPlayer({ sampleRate: RATE, compile: { resolve: resolveSeed } });
    reference.load(PIECE, undefined, { from: 1.5 });
    for (const b of got) expect(b.left).toEqual(reference.render(CHUNK).mix[0]);
    port1.close();
  });

  it('plays keys pressed and let go as the player replaying them headless does, block for block, to the bit (decision 129)', async () => {
    const w = scope();
    serve(w.scope, { resolve: resolveSeed });
    const { port1, port2 } = new MessageChannel();
    w.send({ type: 'init', sampleRate: RATE, chunk: CHUNK, port: port1 });
    w.send({ type: 'load', id: 1, code: PIECE });
    // (a run of hands, each made after the blocks before it, as a page makes them while it plays)
    const script: { after: number; hand: (id: number) => object; replay: (p: ReturnType<typeof createPlayer>) => unknown }[] = [
      { after: 10, hand: (id) => ({ type: 'press', id, voice: 'a', key: 0, velocity: 0.8 }), replay: (p) => p.press('a', 0, 0.8) },
      { after: 12, hand: (id) => ({ type: 'press', id, voice: 'a', key: 7 }), replay: (p) => p.press('a', 7) },
      { after: 30, hand: (id) => ({ type: 'release', id, voice: 'a', key: 0 }), replay: (p) => p.release('a', 0) },
      { after: 45, hand: (id) => ({ type: 'release', id, voice: 'a', key: 7 }), replay: (p) => p.release('a', 7) },
    ];
    const got: ToWorklet[] = [];
    let id = 2;
    for (const s of script) {
      got.push(...(await blocks(port2, s.after - got.length)));
      w.send(s.hand(id));
      const a = w.answer(id++);
      expect(a?.type === 'pressed' ? a.pressed.ok : a?.type === 'moved' && a.moved.ok).toBe(true);
    }
    got.push(...(await blocks(port2, 60 - got.length)));

    const reference = createPlayer({ sampleRate: RATE, compile: { resolve: resolveSeed } });
    reference.load(PIECE);
    for (const [i, b] of got.entries()) {
      for (const s of script) if (s.after === i) s.replay(reference);
      const r = reference.render(CHUNK);
      expect(b.left).toEqual(r.mix[0]);
    }
    port1.close();
  });

  it('plays a fed text the notes laid into it, as the player given them headless does, block for block, to the bit (decision 141)', async () => {
    const w = scope();
    serve(w.scope, { resolve: resolveSeed });
    const { port1, port2 } = new MessageChannel();
    w.send({ type: 'init', sampleRate: RATE, chunk: CHUNK, port: port1 });
    w.send({ type: 'load', id: 1, code: PIECE, at: 0, fed: true });
    const r = compileSource(PIECE, undefined, { resolve: resolveSeed });
    const p = plan(r, codeShifts(r), r.off);
    // (a window laid ahead of the blocks it falls in, stretched, as a feed lays them on another clock)
    const script = [0, 1, 2].map((k) => ({ after: 1 + k * 20, window: windowAt(p, k * 4, 4, { begins: 0 }), at: (k * 20 + 5) * (CHUNK / RATE), scale: 0.05 }));
    const got: ToWorklet[] = [];
    let id = 2;
    for (const s of script) {
      got.push(...(await blocks(port2, s.after - got.length)));
      w.send({ type: 'lay', id, window: s.window, at: s.at, scale: s.scale });
      const a = w.answer(id++);
      expect(a?.type === 'pressed' && a.pressed.ok).toBe(true);
    }
    got.push(...(await blocks(port2, 70 - got.length)));

    const reference = createPlayer({ sampleRate: RATE, compile: { resolve: resolveSeed } });
    reference.load(PIECE, 0, { fed: true });
    let loud = 0;
    for (const [i, b] of got.entries()) {
      for (const s of script) if (s.after === i) reference.lay(s.window, s.at, s.scale);
      const out = reference.render(CHUNK);
      expect(b.left).toEqual(out.mix[0]);
      loud = Math.max(loud, ...b.left.map(Math.abs));
    }
    expect(loud).toBeGreaterThan(0.01);
    port1.close();
  });

  it('plays hands on a resonator and a reel, and a pause, as the player replaying them headless does, block for block, to the bit (decision 138)', async () => {
    const BODY =
      '&pl body=plate loop=D3 0 7 12\n&tune step=8 0 4 7 ~\n&v s=saw loop=C4\n&mix [&tune * &v]\n&tape write=&mix length=2\n&near read=&tape at=.375\n&out loop=SAMPLE_RATE map=sample [&pl * .5, &near * .3]';
    const w = scope();
    serve(w.scope, { resolve: resolveSeed });
    const { port1, port2 } = new MessageChannel();
    w.send({ type: 'init', sampleRate: RATE, chunk: CHUNK, port: port1 });
    w.send({ type: 'load', id: 1, code: BODY });
    const script: { after: number; hand: (id: number) => object; replay: (p: ReturnType<typeof createPlayer>) => unknown }[] = [
      { after: 5, hand: (id) => ({ type: 'hand', id, cell: 'pl', hand: { kind: 'strike', x: 0.2, exciter: 1 } }), replay: (p) => p.strike('pl', 0.2, 1) },
      { after: 15, hand: (id) => ({ type: 'hand', id, cell: 'pl', hand: { kind: 'bow', amount: 0.3 } }), replay: (p) => p.bow('pl', 0.3) },
      { after: 20, hand: (id) => ({ type: 'hand', id, cell: 'tape', hand: { kind: 'scrub', u: 0.1 } }), replay: (p) => p.scrub('tape', 0.1) },
      { after: 30, hand: (id) => ({ type: 'hand', id, cell: 'pl', hand: { kind: 'damp', on: true } }), replay: (p) => p.damp('pl', true) },
      { after: 40, hand: (id) => ({ type: 'hand', id, cell: 'pl', hand: { kind: 'bow', amount: null } }), replay: (p) => p.bow('pl', null) },
      { after: 50, hand: (id) => ({ type: 'hand', id, cell: 'tape', hand: { kind: 'scrub', u: null } }), replay: (p) => p.scrub('tape', null) },
      { after: 55, hand: (id) => ({ type: 'pause', id, on: true }), replay: (p) => p.pause() },
      { after: 60, hand: (id) => ({ type: 'hand', id, cell: 'pl', hand: { kind: 'strike' } }), replay: (p) => p.strike('pl') },
      { after: 65, hand: (id) => ({ type: 'pause', id, on: false }), replay: (p) => p.play() },
    ];
    const got: ToWorklet[] = [];
    let id = 2;
    for (const s of script) {
      got.push(...(await blocks(port2, s.after - got.length)));
      w.send(s.hand(id));
      const a = w.answer(id++);
      expect(a?.type === 'pressed' ? a.pressed.ok : a?.type === 'moved' && a.moved.ok).toBe(true);
    }
    got.push(...(await blocks(port2, 80 - got.length)));

    const reference = createPlayer({ sampleRate: RATE, compile: { resolve: resolveSeed } });
    reference.load(BODY);
    for (const [i, b] of got.entries()) {
      for (const s of script) if (s.after === i) s.replay(reference);
      const r = reference.render(CHUNK);
      expect(b.left).toEqual(r.mix[0]);
    }
    expect(got.some((b) => b.left.some((x) => x !== 0))).toBe(true);
    port1.close();
  });

  it('blocks asked for before the first load are owed: the first piece is heard from its start', async () => {
    const w = scope();
    serve(w.scope, { resolve: resolveSeed });
    const { port1, port2 } = new MessageChannel();
    w.send({ type: 'init', sampleRate: RATE, chunk: CHUNK, port: port1 });
    const got = blocks(port2, 6);
    await new Promise((r) => setTimeout(r, 20));
    w.send({ type: 'load', id: 1, code: '&a loop=A4 lpf=' });
    await new Promise((r) => setTimeout(r, 20));
    w.send({ type: 'load', id: 2, code: PIECE });
    const sent = await got;
    expect(sent.map((b) => b.at)).toEqual([0, 1, 2, 3, 4, 5].map((i) => i * CHUNK));
    const reference = createPlayer({ sampleRate: RATE, compile: { resolve: resolveSeed } });
    reference.load(PIECE);
    for (const b of sent) expect(b.left).toEqual(reference.render(CHUNK).mix[0]);
    port1.close();
  });

  it('renders ahead what a load costs before it compiles while a piece plays, and answers that many asks with nothing (#1188)', async () => {
    const w = scope();
    serve(w.scope, { resolve: resolveSeed });
    const { port1, port2 } = new MessageChannel();
    const got: ToWorklet[] = [];
    port2.on('message', (m: ToWorklet) => got.push(m));
    const settle = () => new Promise((r) => setTimeout(r, 20));
    const need = async (count: number) => (port2.postMessage({ type: 'need', count, frame: 0, context: 0, late: 0 }), await settle());
    w.send({ type: 'init', sampleRate: RATE, chunk: CHUNK, port: port1 });
    // (the first load takes 20 ms as the worker's clock reads it: nothing plays yet, so nothing is rendered ahead)
    const now = performance.now;
    let t = 0;
    performance.now = () => (t += 20);
    try {
      w.send({ type: 'load', id: 1, code: PIECE });
    } finally {
      performance.now = now;
    }
    await need(3);
    expect(got).toHaveLength(3);
    // (a load while it plays: 1.5 × 20 ms is 1440 frames, three blocks, sent before it compiles)
    const NEXT = PIECE.replace('step=4', 'step=8');
    w.send({ type: 'load', id: 2, code: NEXT });
    await settle();
    expect(got).toHaveLength(6);
    const loaded = w.answer(2);
    // (it takes over after them, where the beat falls)
    expect(loaded?.type === 'loaded' && loaded.loaded.at).toBeGreaterThanOrEqual((6 * CHUNK) / RATE);
    // (the worklet's next three asks are answered already; the fourth is rendered)
    await need(2);
    expect(got).toHaveLength(6);
    await need(2);
    expect(got).toHaveLength(7);
    await need(23);
    expect(got.map((b) => b.at)).toEqual(Array.from({ length: 30 }, (_, i) => i * CHUNK));
    // (to the bit, the player loading the second piece after the six blocks, past where it takes over)
    const reference = createPlayer({ sampleRate: RATE, compile: { resolve: resolveSeed } });
    reference.load(PIECE);
    for (const [i, b] of got.entries()) {
      if (i === 6) expect(reference.load(NEXT).at).toBe(loaded?.type === 'loaded' && loaded.loaded.at);
      expect(b.left).toEqual(reference.render(CHUNK).mix[0]);
    }
    expect(30 * CHUNK).toBeGreaterThan(((loaded?.type === 'loaded' && loaded.loaded.at) || 0) * RATE);
    port1.close();
  });

  it('renders nothing ahead of a load where the host asks for none, so a key pressed ahead falls on its frame (#1279)', async () => {
    const w = scope();
    serve(w.scope, { resolve: resolveSeed, loadAhead: 0 });
    const { port1, port2 } = new MessageChannel();
    const got: ToWorklet[] = [];
    port2.on('message', (m: ToWorklet) => got.push(m));
    const settle = () => new Promise((r) => setTimeout(r, 20));
    const need = async (count: number) => (port2.postMessage({ type: 'need', count, frame: 0, context: 0, late: 0 }), await settle());
    w.send({ type: 'init', sampleRate: RATE, chunk: CHUNK, port: port1 });
    const now = performance.now;
    let t = 0;
    performance.now = () => (t += 20);
    try {
      w.send({ type: 'load', id: 1, code: PIECE });
    } finally {
      performance.now = now;
    }
    await need(3);
    expect(got).toHaveLength(3);
    // (a load while it plays, a compile measured at 20 ms before it: nothing sent unasked, and the next ask answered)
    w.send({ type: 'load', id: 2, code: PIECE.replace('step=4', 'step=8') });
    await settle();
    expect(got).toHaveLength(3);
    await need(1);
    expect(got).toHaveLength(4);
    expect(got.map((b) => b.at)).toEqual([0, 1, 2, 3].map((i) => i * CHUNK));
    port1.close();
  });

  it('plays the recordings the host hands in, a voice of sound(…) heard as the player hears it with the same map (#1095)', async () => {
    const ref = `sha256:${'ab'.repeat(32)}`;
    const piece = `&hit s=sound(${ref}) oneshot=1\n&n step=4 0 ~ 0 ~\n&out map=sample [&n * &hit]`;
    const sound = { rate: RATE, channels: [Float32Array.from({ length: 2400 }, (_, i) => Math.sin(i / 7) * (1 - i / 2400))] };
    const sounds = new Map<string, typeof sound>();
    const w = scope();
    serve(w.scope, { sounds });
    // (the host fills its map after the worker starts, as its library is read, before the load that plays it)
    sounds.set(ref, sound);
    const { port1, port2 } = new MessageChannel();
    w.send({ type: 'init', sampleRate: RATE, chunk: CHUNK, port: port1 });
    w.send({ type: 'load', id: 1, code: piece });
    const loaded = w.answer(1);
    expect(loaded?.type === 'loaded' && loaded.loaded.ok).toBe(true);
    const got = await blocks(port2, 20);
    const reference = createPlayer({ sampleRate: RATE, sounds });
    reference.load(piece);
    for (const b of got) expect(b.left).toEqual(reference.render(CHUNK).mix[0]);
    expect(got.some((b) => b.left.some((x) => x !== 0))).toBe(true);
    const silent = createPlayer({ sampleRate: RATE });
    silent.load(piece);
    silent.render(CHUNK);
    expect(silent.diagnostics.some((d) => d.message.includes("hasn't handed in"))).toBe(true);
    port1.close();
  });

  it("sends a tap's readings as it renders, as the pure taps read the player's render; a voice tapped where it renders voices (decision 133)", async () => {
    const w = scope();
    serve(w.scope, { resolve: resolveSeed });
    const { port1, port2 } = new MessageChannel();
    w.send({ type: 'init', sampleRate: RATE, chunk: CHUNK, port: port1, voices: true, hz: 20 });
    w.send({ type: 'tap', id: 1, source: 'mix', ask: { wave: 256, spectrum: 1024 } });
    w.send({ type: 'tap', id: 2, source: 'voice:a' });
    w.send({ type: 'tap', id: 3, source: 'mix', ask: { spectrum: 1000 } });
    expect([1, 2].map((id) => w.answer(id))).toEqual([1, 2].map((id) => ({ type: 'tapped', id, tapped: { ok: true } })));
    expect(w.answer(3)).toMatchObject({ type: 'tapped', tapped: { ok: false, why: expect.stringMatching(/power of two/) } });
    w.send({ type: 'tap', id: 3, source: 'mix', ask: { wave: 256, spectrum: 1024 } });
    w.send({ type: 'load', id: 4, code: PIECE });
    await blocks(port2, 30);
    const sent = w.taps();
    // (30 blocks of 512 at 48 kHz, a reading every 2400 frames)
    expect(sent.map((f) => f.frame)).toEqual([1, 2, 3, 4, 5, 6].map((i) => i * 2400));

    const reference = createPlayer({ sampleRate: RATE, tracks: 'voices', compile: { resolve: resolveSeed } });
    reference.load(PIECE);
    const taps = createTaps({ sampleRate: RATE, hz: 20 });
    taps.open('mix', { wave: 256, spectrum: 1024 });
    taps.open('voice:a');
    const want: TapFrame[] = [];
    for (let i = 0; i < 30; i++) want.push(...taps.feed(reference.render(CHUNK), i * CHUNK));
    expect(sent).toEqual(want as ShellTapFrame[]);
    expect(sent[0]!.readings[1]!.rms[0]).toBeGreaterThan(0);

    w.send({ type: 'untap', id: 5, source: 'voice:a' });
    expect(w.answer(5)).toMatchObject({ tapped: { ok: true } });
    port1.close();
  });

  it('sends the onsets the player lays while it probes, with the worklet’s clock; a worker not probing sends none (#1161)', async () => {
    const reference = createPlayer({ sampleRate: RATE, probe: true, compile: { resolve: resolveSeed } });
    reference.load(PIECE);
    const want = [];
    for (let i = 0; i < 200; i++) (reference.render(CHUNK), want.push(...reference.onsets()));
    expect(want.length).toBeGreaterThan(2);

    const w = scope();
    serve(w.scope, { resolve: resolveSeed });
    const { port1, port2 } = new MessageChannel();
    w.send({ type: 'init', sampleRate: RATE, chunk: CHUNK, port: port1, probe: true });
    w.send({ type: 'load', id: 1, code: PIECE });
    await blocks(port2, 200);
    const sent = w.answers.flatMap((a) => (a.type === 'onsets' ? [a] : []));
    expect(sent.flatMap((a) => a.onsets)).toEqual(want);
    // (one more block asked for at the end of one played: the clock then comes with what it lays)
    await new Promise<void>((resolve) => {
      port2.once('message', () => resolve());
      port2.postMessage({ type: 'need', count: 1, frame: 3 * CHUNK, context: 9000, late: 0 });
    });
    expect(w.answers.at(-1)).toMatchObject({ type: 'onsets', clock: { frame: 3 * CHUNK, context: 9000 } });
    port1.close();

    const quiet = scope();
    serve(quiet.scope, { resolve: resolveSeed });
    const two = new MessageChannel();
    quiet.send({ type: 'init', sampleRate: RATE, chunk: CHUNK, port: two.port1 });
    quiet.send({ type: 'load', id: 1, code: PIECE });
    await blocks(two.port2, 10);
    expect(quiet.answers.some((a) => a.type === 'onsets')).toBe(false);
    quiet.send({ type: 'probe', id: 2, on: true });
    expect(quiet.answer(2)).toEqual({ type: 'probed', id: 2, on: true });
    await blocks(two.port2, 10);
    expect(quiet.answers.filter((a) => a.type === 'onsets').length).toBe(1);
    two.port1.close();
  });

  it('a voice is not tapped where the shell renders the mix alone', () => {
    const w = scope();
    serve(w.scope);
    const { port1 } = new MessageChannel();
    w.send({ type: 'init', sampleRate: RATE, chunk: CHUNK, port: port1 });
    w.send({ type: 'tap', id: 1, source: 'voice:a' });
    expect(w.answer(1)).toMatchObject({ tapped: { ok: false, why: expect.stringMatching(/voices: true/) } });
    w.send({ type: 'tap', id: 2, source: 'mix' });
    expect(w.answer(2)).toMatchObject({ tapped: { ok: true } });
    port1.close();
  });

  it('a piece that does not compile answers with its diagnostics; a message before init answers an error', () => {
    const early = scope();
    serve(early.scope);
    early.send({ type: 'load', id: 7, code: PIECE });
    expect(early.answer(7)).toMatchObject({ type: 'error', id: 7 });

    const w = scope();
    serve(w.scope);
    const { port1 } = new MessageChannel();
    w.send({ type: 'init', sampleRate: RATE, chunk: CHUNK, port: port1 });
    w.send({ type: 'load', id: 1, code: '&a loop=A4 lpf=' });
    const a = w.answer(1);
    expect(a?.type === 'loaded' && !a.loaded.ok && a.loaded.diagnostics.length > 0).toBe(true);
    port1.close();
  });

  it('plays what the worklet’s input played, where it says, as the player given it does; a take is it, to the bit (decision 118)', async () => {
    const LIVE = '&ep s=input(mic) lpf=2000\n&out map=sample postgain=1 [&ep]';
    const w = scope();
    serve(w.scope, { resolve: resolveSeed });
    const { port1, port2 } = new MessageChannel();
    w.send({ type: 'init', sampleRate: RATE, chunk: CHUNK, port: port1 });
    w.send({ type: 'load', id: 1, code: LIVE });
    const heard = Array.from({ length: 2 }, (_, c) => Float32Array.from({ length: 8 * CHUNK }, (_, i) => Math.sin(i * (0.01 + c * 0.003)) * 0.5));
    // (sent on the worklet's channel before the blocks are asked for, as the worklet sends them)
    for (let b = 0; b < 8; b++) port2.postMessage({ type: 'input', name: 'mic', at: 2 * CHUNK + b * CHUNK, channels: heard.map((c) => c.slice(b * CHUNK, (b + 1) * CHUNK)) });
    const got = await blocks(port2, 10);
    const reference = createPlayer({ sampleRate: RATE, compile: { resolve: resolveSeed } });
    reference.load(LIVE);
    reference.input('mic', 2 * CHUNK, heard);
    for (const b of got) {
      const r = reference.render(CHUNK);
      expect(b.left).toEqual(r.mix[0]);
      expect(b.right).toEqual(r.mix[1]);
    }
    expect(got[2]!.left.some((x) => x !== 0)).toBe(true);
    expect(got[0]!.left.every((x) => x === 0)).toBe(true);
    w.send({ type: 'take', id: 2, name: 'mic', from: (2 * CHUNK) / RATE, to: (10 * CHUNK) / RATE });
    const took = w.answer(2);
    expect(took?.type === 'took' && took.take.channels.map((c) => [...c])).toEqual(heard.map((c) => [...c]));
    w.send({ type: 'stats', id: 3 });
    const stats = w.answer(3);
    expect(stats?.type === 'stats' && stats.stats.inputLate).toBe(0);
    port1.close();
  });
});

/** The worklet's processor, made from its source with stand-ins for an AudioWorkletGlobalScope. */
function processor(chunk: number, ring: number, inputs: readonly string[] = [], delay = 0) {
  let made: { new (o: unknown): unknown } | null = null;
  const sent: { type: string; count: number; frame: number; late: number; name?: string; at?: number; channels?: Float32Array[] }[] = [];
  class AudioWorkletProcessor {
    port = { onmessage: null as ((e: { data: unknown }) => void) | null };
  }
  const register = (name: string, c: { new (o: unknown): unknown }) => (expect(name).toBe(PROCESSOR_NAME), (made = c));
  new Function('AudioWorkletProcessor', 'registerProcessor', 'currentFrame', PROCESSOR)(AudioWorkletProcessor, register, 0);
  const p = new made!({ processorOptions: { chunk, ring, inputs, delay } }) as AudioWorkletProcessor & { process(i: unknown, o: Float32Array[][]): boolean };
  const worker = { onmessage: null as ((e: { data: unknown }) => void) | null, postMessage: (m: (typeof sent)[number]) => sent.push(m) };
  p.port.onmessage!({ data: { type: 'port', port: worker } });
  const block = (at: number, from: number, cards?: ToWorklet['cards']) => {
    const left = Float32Array.from({ length: chunk }, (_, i) => from + i);
    worker.onmessage!({ data: { type: 'block', at, left, right: left.map((x) => -x), ...(cards ? { cards } : {}) } });
  };
  /** A quantum on `count` outputs. */
  const outputs = (count: number, heard: Float32Array[][] = []) => {
    const out = Array.from({ length: count }, () => [new Float32Array(128).fill(9), new Float32Array(128).fill(9)]);
    expect(p.process(heard, out)).toBe(true);
    return out;
  };
  const quantum = (heard: Float32Array[][] = []) => outputs(1, heard)[0]!;
  return { sent, block, quantum, outputs };
}

describe('the worklet', () => {
  it('asks for the ring, plays the blocks in order across quanta, asks for one more per block played', () => {
    const w = processor(CHUNK, 3 * CHUNK);
    expect(w.sent).toEqual([{ type: 'need', count: 3, frame: 0, context: 0, late: 0 }]);
    w.block(0, 0);
    w.block(CHUNK, CHUNK);
    const played: number[] = [];
    for (let q = 0; q < 8; q++) {
      const [l, r] = w.quantum();
      played.push(...l!);
      expect(r).toEqual(l!.map((x) => -x));
    }
    expect(played).toEqual(Array.from({ length: 2 * CHUNK }, (_, i) => i));
    expect(w.sent.slice(1).map((m) => [m.count, m.frame, m.late])).toEqual([
      [1, CHUNK, 0],
      [1, 2 * CHUNK, 0],
    ]);
  });

  it('plays each sound card on an output of its own, frame for frame with the mix; one with no card is silent (decision 149)', () => {
    const w = processor(CHUNK, CHUNK);
    const of = (k: number) => [Float32Array.from({ length: CHUNK }, (_, i) => k * i), Float32Array.from({ length: CHUNK }, (_, i) => -k * i)] as const;
    w.block(0, 0, [of(2), of(3)]);
    for (let q = 0; q < 4; q++) {
      const [mix, a, b, none] = w.outputs(4);
      expect(a!.map((c) => [...c])).toEqual(mix!.map((c) => [...c.map((x) => 2 * x)]));
      expect(b!.map((c) => [...c])).toEqual(mix!.map((c) => [...c.map((x) => 3 * x)]));
      expect(none!.every((c) => c.every((x) => x === 0))).toBe(true);
    }
    expect(w.outputs(3).every((o) => o.every((c) => c.every((x) => x === 0)))).toBe(true);
  });

  it('a quantum with no block is silence, counted; the piece goes on where it was', () => {
    const w = processor(CHUNK, CHUNK);
    const [before] = w.quantum();
    expect(before!.every((x) => x === 0)).toBe(true);
    w.block(0, 1);
    for (let q = 0; q < 4; q++) w.quantum();
    const [gap] = w.quantum();
    expect(gap!.every((x) => x === 0)).toBe(true);
    w.block(CHUNK, CHUNK + 1);
    const [after] = w.quantum();
    expect(after![0]).toBe(CHUNK + 1);
    for (let q = 0; q < 3; q++) w.quantum();
    // the first quantum, before any block, isn't late: nothing was playing yet
    expect(w.sent.at(-1)).toMatchObject({ frame: 2 * CHUNK, late: 1 });
  });

  it('sends what its input heard, a block at a time, a ring on, before it asks for the next block (decision 118)', () => {
    const w = processor(CHUNK, 2 * CHUNK, ['mic'], 2 * CHUNK);
    // (a quantum before any block: nothing of the player's, nothing kept)
    w.quantum([[Float32Array.from({ length: 128 }, () => 9)]]);
    w.block(0, 0);
    w.block(CHUNK, CHUNK);
    const mono = (q: number) => [[Float32Array.from({ length: 128 }, (_, i) => q * 128 + i)]];
    for (let q = 0; q < 8; q++) w.quantum(mono(q));
    const kinds = w.sent.slice(1).map((m) => (m.type === 'input' ? `input@${m.at}` : `need@${m.frame}`));
    expect(kinds).toEqual([`input@${2 * CHUNK}`, `need@${CHUNK}`, `input@${3 * CHUNK}`, `need@${2 * CHUNK}`]);
    const inputs = w.sent.filter((m) => m.type === 'input');
    expect(inputs.map((m) => m.channels!.length)).toEqual([1, 1]);
    expect([...inputs[0]!.channels![0]!, ...inputs[1]!.channels![0]!]).toEqual(Array.from({ length: 2 * CHUNK }, (_, i) => i));
  });
});
