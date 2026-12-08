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
export declare const PROCESSOR_NAME = "cells-player";
/** The processor's source, for `audioWorklet.addModule` (a Blob URL of it: `processorUrl`). */
export declare const PROCESSOR = "\nclass CellsPlayer extends AudioWorkletProcessor {\n  constructor(options) {\n    super();\n    const o = (options && options.processorOptions) || {};\n    this.chunk = o.chunk;\n    this.ring = o.ring;\n    this.queue = [];\n    this.head = 0;\n    this.late = 0;\n    this.started = false;\n    this.played = 0;\n    this.worker = null;\n    this.port.onmessage = (e) => {\n      const m = e.data;\n      if (m && m.type === 'port') {\n        this.worker = m.port;\n        this.worker.onmessage = (w) => {\n          if (w.data && w.data.type === 'block') {\n            this.queue.push(w.data);\n            if (!this.started) (this.started = true), (this.played = w.data.at);\n          }\n        };\n        this.worker.postMessage({ type: 'need', count: Math.max(1, Math.ceil(this.ring / this.chunk)), frame: 0, context: this.now(), late: 0 });\n      }\n    };\n  }\n  now() {\n    return currentFrame;\n  }\n  process(_inputs, outputs) {\n    const out = outputs[0];\n    const left = out[0];\n    const right = out[1] || out[0];\n    const n = left.length;\n    let i = 0;\n    while (i < n) {\n      const b = this.queue[0];\n      if (!b) {\n        for (let k = i; k < n; k++) (left[k] = 0), (right[k] = 0);\n        if (this.started) this.late++;\n        break;\n      }\n      const take = Math.min(n - i, b.left.length - this.head);\n      for (let k = 0; k < take; k++) (left[i + k] = b.left[this.head + k]), (right[i + k] = b.right[this.head + k]);\n      i += take;\n      this.head += take;\n      this.played += take;\n      if (this.head >= b.left.length) {\n        this.queue.shift();\n        this.head = 0;\n        this.worker.postMessage({ type: 'need', count: 1, frame: this.played, context: this.now() + i, late: this.late });\n      }\n    }\n    return true;\n  }\n}\nregisterProcessor('cells-player', CellsPlayer);\n";
