// @ts-check
/**
 * The Android latency page's report (#1091): a run's numbers into the Markdown pasted on the issue. Pure: no page, no
 * clock, so `tools/latency.test.ts` checks it in Node and the page (`measure.js`) only gathers.
 */

/**
 * @typedef {{ t: number; late: number; played: number; hidden: boolean }} Sample
 *   A reading of the shell's stats during a phase: `t` seconds of the context since the phase began, `late` and `played`
 *   as `stats()` counts them since the shell started, `hidden` whether the page was hidden then.
 * @typedef {{
 *   ring: number; ringMs: number; screen: 'on' | 'off'; seconds: number; hiddenSeconds: number;
 *   played: number; late: number; samples: Sample[]; worstMs: number; meanMs: number; setsMs: number[];
 *   fallback: string | null; output: number; base: number;
 * }} Phase
 *   One stretch of playing: the ring in frames and in ms, the screen asked for, how long it played and how much of it
 *   hidden, the quanta played and late, the worker's block (worst and mean, ms), and how long after a set it was heard
 *   (ms, against the worklet's clock; empty with the screen off, where the page's timers are throttled).
 * @typedef {{ ringMs: number; clicksMs: number[] }} LoopRing
 * @typedef {{ ok: boolean; why?: string; noise?: number; threshold?: number; baselineMs: number[]; rings: LoopRing[]; inputLatency?: number }} Loopback
 *   Speaker to microphone: a click started on the context now (`baselineMs`), and a key pressed into the shell now
 *   (`rings`), each from the call to the frame the microphone's worklet first heard it.
 * @typedef {{
 *   started: string; finished: string | null; page: string; piece: string; minutes: number;
 *   device: Record<string, string | number | undefined>;
 *   context: { rate: number; base: number; output: number };
 *   loopback: Loopback | null; phases: Phase[]; notes: string[];
 * }} Run
 */

/** @param {number[]} xs */
export const median = (xs) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/** @param {number[]} xs */
const worst = (xs) => (xs.length ? Math.max(...xs) : NaN);

/** @param {number} x @param {number} [digits] */
const fixed = (x, digits = 1) => (Number.isFinite(x) ? x.toFixed(digits) : '–');

/**
 * Late quanta in each minute of a phase: each sample's new late quanta go to the minute it was read in. A page throttled
 * with its screen off reads seldom (once a minute, in Chrome), so a minute's count may hold a few seconds of the one before.
 * @param {Sample[]} samples
 * @returns {number[]}
 */
export function perMinute(samples) {
  /** @type {number[]} */
  const minutes = [];
  let before = samples.length ? samples[0].late : 0;
  for (const s of samples) {
    const m = Math.max(0, Math.floor(s.t / 60 - 1e-9));
    while (minutes.length <= m) minutes.push(0);
    minutes[m] += s.late - before;
    before = s.late;
  }
  return minutes;
}

/** @param {Phase} p */
export function summarize(p) {
  const minutes = perMinute(p.samples);
  const span = p.seconds / 60;
  return {
    latePerMinute: span > 0 ? p.late / span : NaN,
    worstMinute: minutes.length ? Math.max(...minutes) : 0,
    minutes,
    hiddenShare: p.seconds > 0 ? p.hiddenSeconds / p.seconds : 0,
  };
}

/**
 * The report, as Markdown for the issue: a table a phase, the speaker-to-microphone delays, and the run as JSON.
 * @param {Run} run
 */
export function formatReport(run) {
  const d = run.device;
  const lines = [];
  lines.push(`### Android Chrome: the host shell's ring (#1091)`, '');
  lines.push(`- **Device:** ${[d.model, d.platform && `${d.platform} ${d.platformVersion ?? ''}`.trim(), d.browser].filter(Boolean).join(', ') || d.ua}`);
  lines.push(
    `- **Context:** ${run.context.rate} Hz, base latency ${fixed(run.context.base * 1000)} ms, output latency ${fixed(run.context.output * 1000)} ms (as Chrome reports them)`,
  );
  const fallbacks = [...new Set(run.phases.map((p) => p.fallback).filter(Boolean))];
  lines.push(`- **Shell:** ${fallbacks.length ? `fallback (${fallbacks.join('; ')})` : 'the worklet'}; blocks of 512 frames; piece \`${run.piece}\`; page ${run.page}`);
  lines.push(`- **Run:** ${run.started} to ${run.finished ?? '(not finished)'}, ${run.minutes} min a phase`);
  lines.push('');
  if (run.phases.length) {
    lines.push('| ring | screen | played | hidden | late quanta | late / min | worst minute | worker block mean / worst | a set heard after (median / worst) |');
    lines.push('|---|---|---|---|---|---|---|---|---|');
    for (const p of run.phases) {
      const s = summarize(p);
      const sets = p.setsMs.length ? `${fixed(median(p.setsMs))} / ${fixed(worst(p.setsMs))} ms` : '–';
      lines.push(
        `| ${fixed(p.ringMs)} ms (${p.ring} frames) | ${p.screen} | ${fixed(p.seconds / 60)} min | ${Math.round(s.hiddenShare * 100)} % | ${p.late} of ${Math.round(p.played / 128)} | ${fixed(s.latePerMinute, 2)} | ${s.worstMinute} | ${fixed(p.meanMs, 2)} / ${fixed(p.worstMs, 1)} ms | ${sets} |`,
      );
    }
    lines.push('');
    lines.push('Late quanta minute by minute:');
    lines.push('');
    for (const p of run.phases) lines.push(`- ${fixed(p.ringMs)} ms, screen ${p.screen}: ${summarize(p).minutes.join(' ') || '–'}`);
    lines.push('');
  }
  const l = run.loopback;
  if (l && l.ok) {
    const base = median(l.baselineMs);
    lines.push(`**Speaker to microphone** (a click from the call to the frame the microphone heard it; it holds the output's and the input's own latency):`, '');
    lines.push(`- a click started on the context now: median ${fixed(base)} ms, worst ${fixed(worst(l.baselineMs))} ms (${l.baselineMs.length} heard)`);
    for (const r of l.rings) {
      const m = median(r.clicksMs);
      lines.push(
        `- a key pressed into the shell, ring ${fixed(r.ringMs)} ms: median ${fixed(m)} ms, worst ${fixed(worst(r.clicksMs))} ms (${r.clicksMs.length} heard); the shell's own: ${fixed(m - base)} ms`,
      );
    }
    lines.push('');
  } else if (l) lines.push(`**Speaker to microphone:** not measured (${l.why ?? 'no reason given'}).`, '');
  for (const n of run.notes) lines.push(`> ${n}`);
  if (run.notes.length) lines.push('');
  lines.push('<details><summary>The run as JSON</summary>', '', '```json', JSON.stringify(run), '```', '', '</details>');
  return lines.join('\n');
}
