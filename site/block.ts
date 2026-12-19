/**
 * A ```cells fence as the site renders it (decision 137): an editor coloured as Cell studio colours code, ▶ and ■,
 * reset, what the compiler said on the line it said it of, and a roll of the notes it plays. The block knows nothing
 * of what it plays: the page hears it (`pages.ts`) and tells it.
 */
import type { Played } from '../src/engine/realize';
import { tokenize } from '../src/engine/highlight';
import { ROLL_SECONDS, type Page, type Said, type Slider } from './pages';
import { drawRoll } from './roll';
import { encodeText, SHARED, STUDIO } from './share';

export interface Block {
  readonly el: HTMLElement;
  /** The text as edited now. */
  value(): string;
  /**
   * What it plays: its notes for the roll (its first page, and any later page by `page`; null keeps the roll as it is),
   * what was said, and how it is heard (a note under the bar).
   */
  show(heard: { readonly events: readonly Played[] | null; readonly page: Page | null; readonly said: readonly Said[]; readonly note: string; readonly playable: boolean }): void;
  playing(on: boolean, at?: number | null): void;
  /** Its sliders, rebuilt (at their written values) when the text heard changes; `moved` as one is moved. */
  sliders(list: readonly Slider[], moved: (slider: Slider, value: number) => void): void;
}

/** What a block shares: the text a link carries (a piece's blocks joined, a sample as edited). */
export interface BlockOptions {
  readonly shared?: () => string;
}

/** A slider's position (0 to 1000 on a log scale) as its value, and back. */
const fromPosition = (s: Slider, p: number) => (s.log ? s.lo * (s.hi / s.lo) ** (p / 1000) : p);
const toPosition = (s: Slider, v: number) => (s.log ? (1000 * Math.log(v / s.lo)) / Math.log(s.hi / s.lo) : v);
const shown = (v: number) => String(+v.toFixed(Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2));

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** A text painted: a span a token, a line marked where the compiler said something of it. */
function paint(text: string, marked: ReadonlyMap<number, Said['severity']>): string {
  return text
    .split('\n')
    .map((line, i) => {
      const tokens = tokenize(line)
        .map((t) => (t.kind === 'space' ? escape(t.text) : `<span class="t-${t.kind}">${escape(t.text)}</span>`))
        .join('');
      const mark = marked.get(i + 1);
      return mark ? `<span class="said-${mark}">${tokens || ' '}</span>` : tokens;
    })
    .join('\n');
}

/** A block for `code`; `edited` is called (debounced) with the text as it is edited, `toggle` on ▶/■. */
export function createBlock(code: string, edited: () => void, toggle: () => void, options: BlockOptions = {}): Block {
  const el = document.createElement('figure');
  el.className = 'cell';
  el.innerHTML = `
    <div class="bar"><button class="play" type="button">▶ play</button><button class="reset" type="button" hidden>reset</button><span class="note"></span><button class="link" type="button" title="a link to this text, as edited">link</button><a class="studio" target="_blank" rel="noopener" title="open this text in Cell studio">Cell studio ↗</a></div>
    <div class="code"><pre aria-hidden="true"></pre><textarea spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="cells code"></textarea></div>
    <div class="sliders" hidden></div>
    <canvas class="roll" hidden></canvas>
    <ul class="said"></ul>`;
  const area = el.querySelector('textarea')!;
  const pre = el.querySelector('pre')!;
  const button = el.querySelector<HTMLButtonElement>('.play')!;
  const reset = el.querySelector<HTMLButtonElement>('.reset')!;
  const note = el.querySelector<HTMLElement>('.note')!;
  const canvas = el.querySelector('canvas')!;
  const list = el.querySelector('ul')!;
  const panel = el.querySelector<HTMLElement>('.sliders')!;
  const link = el.querySelector<HTMLButtonElement>('.link')!;
  const studio = el.querySelector<HTMLAnchorElement>('.studio')!;
  const shared = options.shared ?? (() => area.value);
  link.addEventListener('click', async () => {
    const url = new URL(`${SHARED}${await encodeText(shared())}`, location.href).href;
    try {
      await navigator.clipboard.writeText(url);
      link.textContent = 'copied';
      setTimeout(() => (link.textContent = 'link'), 1500);
    } catch {
      // (no clipboard here: the link's own page, whose address is the link)
      location.href = url;
    }
  });
  // (Cell studio's address for the text, written again a moment after each edit)
  const aim = async () => void (studio.href = `${STUDIO}#cells=${await encodeText(shared())}`);
  let marked = new Map<number, Said['severity']>();
  let events: readonly Played[] = [];
  let page: Page | null = null;
  // (the page the roll shows while it plays: its start in the piece's seconds, and its notes)
  let turned = { from: 0, events };

  const fit = () => {
    const lines = area.value.split('\n');
    area.rows = lines.length;
    area.cols = Math.max(20, ...lines.map((l) => l.length + 1));
    pre.innerHTML = `${paint(area.value, marked)}\n`;
    reset.hidden = area.value === code;
  };
  area.value = code;
  fit();
  void aim();
  studio.addEventListener('pointerenter', () => void aim());

  let timer: ReturnType<typeof setTimeout> | undefined;
  area.addEventListener('input', () => {
    fit();
    clearTimeout(timer);
    timer = setTimeout(() => (edited(), void aim()), 250);
  });
  area.addEventListener('keydown', (e) => {
    // (Tab indents rather than leaving the block; Escape leaves it)
    if (e.key === 'Tab' && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      area.setRangeText('  ', area.selectionStart, area.selectionEnd, 'end');
      area.dispatchEvent(new Event('input'));
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      toggle();
    }
  });
  reset.addEventListener('click', () => {
    area.value = code;
    area.dispatchEvent(new Event('input'));
  });
  button.addEventListener('click', toggle);

  return {
    el,
    value: () => area.value,
    show(heard) {
      marked = new Map(heard.said.filter((s) => s.line > 0 && s.severity !== 'info').map((s) => [s.line, s.severity]));
      fit();
      list.innerHTML = heard.said
        .filter((s) => s.severity !== 'info')
        .slice(0, 6)
        .map((s) => `<li class="said-${s.severity}">${s.line > 0 ? `line ${s.line}: ` : ''}${escape(s.message)}</li>`)
        .join('');
      note.textContent = heard.note;
      button.disabled = !heard.playable;
      if (heard.events) {
        events = heard.events;
        page = heard.page;
        turned = { from: 0, events };
        canvas.hidden = events.length === 0;
        if (events.length) drawRoll(canvas, events);
      }
    },
    sliders(sliders, moved) {
      panel.hidden = sliders.length === 0;
      panel.innerHTML = '';
      for (const s of sliders) {
        const row = document.createElement('label');
        const out = document.createElement('output');
        if (s.choices) {
          const select = document.createElement('select');
          s.choices.forEach((c, i) => select.add(new Option(c, String(s.lo + i), false, s.lo + i === s.value)));
          select.addEventListener('change', () => moved(s, Number(select.value)));
          row.append(s.label, select);
        } else {
          const input = document.createElement('input');
          input.type = 'range';
          input.min = String(s.log ? 0 : s.lo);
          input.max = String(s.log ? 1000 : s.hi);
          input.step = s.log ? '1' : String(s.step || 'any');
          input.value = String(toPosition(s, s.value));
          out.textContent = shown(s.value);
          input.addEventListener('input', () => {
            const v = fromPosition(s, Number(input.value));
            out.textContent = shown(v);
            moved(s, v);
          });
          row.append(s.label, input, out);
        }
        panel.append(row);
      }
    },
    playing(on, at = null) {
      el.classList.toggle('playing', on);
      button.textContent = on ? '■ stop' : '▶ play';
      if (canvas.hidden) return;
      // (past its first page the roll turns to the page that plays now: a piece seldom comes round in ROLL_SECONDS)
      const from = on && at !== null && page ? Math.floor(at / ROLL_SECONDS) * ROLL_SECONDS : 0;
      if (from !== turned.from) turned = { from, events: from === 0 ? events : page!(from) };
      drawRoll(canvas, turned.events, on ? at : null, turned.from);
    },
  };
}
