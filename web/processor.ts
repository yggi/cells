/**
 * The worklet (decision 124): an AudioWorkletProcessor that plays the player's blocks as they come, from a ring the
 * worker keeps `ring` frames deep. It is a source text, loaded from a Blob URL, so no bundler has to know a worklet is
 * there: it imports nothing.
 *
 * - It asks the worker for the ring's blocks once its port arrives, then for one more each time it has played one out.
 * - `process()` allocates nothing per render quantum: it copies frame by frame, and posts one message a block played.
 * - Where no worklet loads, the page runs the same class on a ScriptProcessorNode (`index.ts`), its `now()` its own.
 * - A quantum with no block to play is silence, counted (`late`) and said in its next message; nothing is invented, and
 *   the piece goes on where it was when the next block comes.
 * - Its first output is the mix; each one after it (decision 149, `cards`) a sound card of the piece's, on the same frames.
 * - Its inputs (decision 118, `inputs`: a name each) are what it hears: each quantum's frames are kept on the player's
 *   frames it played them over, and sent a block at a time to be heard `delay` frames later (the ring's depth: the
 *   worker renders that far ahead), each block before the next block is asked for, on the same channel, so the worker
 *   has it when it renders the frames it falls on. A block's buffers are made once it is sent; a quantum played late
 *   has no frames of the player's, and what it heard is dropped with it.
 */

/** The name the processor is registered under. */
export const PROCESSOR_NAME = 'cells-player';

/** The processor's source, for `audioWorklet.addModule` (a Blob URL of it: `processorUrl`). */
export const PROCESSOR = `
class CellsPlayer extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const o = (options && options.processorOptions) || {};
    this.chunk = o.chunk;
    this.ring = o.ring;
    this.inputs = o.inputs || [];
    this.delay = o.delay || 0;
    this.queue = [];
    this.head = 0;
    this.late = 0;
    this.started = false;
    this.played = 0;
    this.worker = null;
    this.ended = 0;
    this.endFrame = 0;
    this.endContext = 0;
    this.heard = this.inputs.map(() => this.blank());
    this.heardFrom = 0;
    this.heardLength = 0;
    this.port.onmessage = (e) => {
      const m = e.data;
      if (m && m.type === 'port') {
        this.worker = m.port;
        this.worker.onmessage = (w) => {
          if (w.data && w.data.type === 'block') {
            this.queue.push(w.data);
            if (!this.started) (this.started = true), (this.played = w.data.at), (this.heardFrom = w.data.at);
          }
        };
        this.worker.postMessage({ type: 'need', count: Math.max(1, Math.ceil(this.ring / this.chunk)), frame: 0, context: this.now(), late: 0 });
      }
    };
  }
  now() {
    return currentFrame;
  }
  blank() {
    return { left: new Float32Array(this.chunk), right: new Float32Array(this.chunk), channels: 0 };
  }
  hear(inputs, from, count) {
    while (count > 0) {
      const c = Math.min(count, this.chunk - this.heardLength);
      for (let j = 0; j < this.inputs.length; j++) {
        const chans = (inputs && inputs[j]) || [];
        const h = this.heard[j];
        if (chans.length > h.channels) h.channels = Math.min(2, chans.length);
        const l = chans[0];
        const r = chans[1] || chans[0];
        for (let k = 0; k < c; k++) (h.left[this.heardLength + k] = l ? l[from + k] : 0), (h.right[this.heardLength + k] = r ? r[from + k] : 0);
      }
      this.heardLength += c;
      from += c;
      count -= c;
      if (this.heardLength >= this.chunk) this.send();
    }
  }
  send() {
    if (!this.heardLength || !this.worker) return;
    for (let j = 0; j < this.inputs.length; j++) {
      const h = this.heard[j];
      const n = this.heardLength;
      const channels = h.channels > 1 ? [h.left.subarray(0, n), h.right.subarray(0, n)] : h.channels ? [h.left.subarray(0, n)] : [];
      if (channels.length) this.worker.postMessage({ type: 'input', name: this.inputs[j], at: this.heardFrom + this.delay, channels }, channels.map((c) => c.buffer));
      this.heard[j] = this.blank();
    }
    this.heardFrom += this.heardLength;
    this.heardLength = 0;
  }
  process(inputs, outputs) {
    const out = outputs[0];
    const left = out[0];
    const right = out[1] || out[0];
    const n = left.length;
    // (the outputs after the first: a sound card each)
    const cards = outputs.length - 1;
    let i = 0;
    while (i < n) {
      const b = this.queue[0];
      if (!b) {
        for (const o of outputs) for (const c of o) for (let k = i; k < n; k++) c[k] = 0;
        if (this.started) this.late++;
        break;
      }
      const take = Math.min(n - i, b.left.length - this.head);
      for (let k = 0; k < take; k++) (left[i + k] = b.left[this.head + k]), (right[i + k] = b.right[this.head + k]);
      for (let j = 0; j < cards; j++) {
        const to = outputs[j + 1];
        const from = b.cards && b.cards[j];
        for (let c = 0; c < to.length; c++) for (let k = 0; k < take; k++) to[c][i + k] = from ? from[c][this.head + k] : 0;
      }
      // (what the inputs played over these frames: the player's, from heardFrom on)
      if (this.inputs.length) {
        if (this.played !== this.heardFrom + this.heardLength) this.send(), (this.heardFrom = this.played);
        this.hear(inputs, i, take);
      }
      i += take;
      this.head += take;
      this.played += take;
      if (this.head >= b.left.length) {
        this.queue.shift();
        this.head = 0;
        this.ended++;
        this.endFrame = this.played;
        this.endContext = this.now() + i;
      }
    }
    // (the blocks played out asked for once the inputs heard over them are sent: the worker has them first)
    if (this.ended) {
      this.worker.postMessage({ type: 'need', count: this.ended, frame: this.endFrame, context: this.endContext, late: this.late });
      this.ended = 0;
    }
    return true;
  }
}
registerProcessor('${PROCESSOR_NAME}', CellsPlayer);
`;
