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
    this.queue = [];
    this.head = 0;
    this.late = 0;
    this.started = false;
    this.played = 0;
    this.worker = null;
    this.port.onmessage = (e) => {
      const m = e.data;
      if (m && m.type === 'port') {
        this.worker = m.port;
        this.worker.onmessage = (w) => {
          if (w.data && w.data.type === 'block') {
            this.queue.push(w.data);
            if (!this.started) (this.started = true), (this.played = w.data.at);
          }
        };
        this.worker.postMessage({ type: 'need', count: Math.max(1, Math.ceil(this.ring / this.chunk)), frame: 0, context: this.now(), late: 0 });
      }
    };
  }
  now() {
    return currentFrame;
  }
  process(_inputs, outputs) {
    const out = outputs[0];
    const left = out[0];
    const right = out[1] || out[0];
    const n = left.length;
    let i = 0;
    while (i < n) {
      const b = this.queue[0];
      if (!b) {
        for (let k = i; k < n; k++) (left[k] = 0), (right[k] = 0);
        if (this.started) this.late++;
        break;
      }
      const take = Math.min(n - i, b.left.length - this.head);
      for (let k = 0; k < take; k++) (left[i + k] = b.left[this.head + k]), (right[i + k] = b.right[this.head + k]);
      i += take;
      this.head += take;
      this.played += take;
      if (this.head >= b.left.length) {
        this.queue.shift();
        this.head = 0;
        this.worker.postMessage({ type: 'need', count: 1, frame: this.played, context: this.now() + i, late: this.late });
      }
    }
    return true;
  }
}
registerProcessor('${PROCESSOR_NAME}', CellsPlayer);
`;
