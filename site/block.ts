/**
 * A ```cells fence as the site renders it (decision 137): an editor coloured as Cell studio colours code, ▶ and ■,
 * reset, what the compiler said on the line it said it of, and a roll of the notes it plays. The block knows nothing
 * of what it plays: the page hears it (`pages.ts`) and tells it.
 */
import type { Played } from '../src/engine/realize';
import { tokenize } from './highlight';
import type { Said } from './pages';
import { drawRoll } from './roll';

export interface Block {
  readonly el: HTMLElement;
  /** The text as edited now. */
  value(): string;
  /** What it plays: its notes for the roll, what was said, and how it is heard (a note under the bar); null text: nothing. */
  show(heard: { readonly events: readonly Played[] | null; readonly said: readonly Said[]; readonly note: string; readonly playable: boolean }): void;
  playing(on: boolean, at?: number | null): void;
}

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
export function createBlock(code: string, edited: () => void, toggle: () => void): Block {
  const el = document.createElement('figure');
  el.className = 'cell';
  el.innerHTML = `
    <div class="bar"><button class="play" type="button">▶ play</button><button class="reset" type="button" hidden>reset</button><span class="note"></span></div>
    <div class="code"><pre aria-hidden="true"></pre><textarea spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="cells code"></textarea></div>
    <canvas class="roll" hidden></canvas>
    <ul class="said"></ul>`;
  const area = el.querySelector('textarea')!;
  const pre = el.querySelector('pre')!;
  const button = el.querySelector<HTMLButtonElement>('.play')!;
  const reset = el.querySelector<HTMLButtonElement>('.reset')!;
  const note = el.querySelector<HTMLElement>('.note')!;
  const canvas = el.querySelector('canvas')!;
  const list = el.querySelector('ul')!;
  let marked = new Map<number, Said['severity']>();
  let events: readonly Played[] = [];

  const fit = () => {
    const lines = area.value.split('\n');
    area.rows = lines.length;
    area.cols = Math.max(20, ...lines.map((l) => l.length + 1));
    pre.innerHTML = `${paint(area.value, marked)}\n`;
    reset.hidden = area.value === code;
  };
  area.value = code;
  fit();

  let timer: ReturnType<typeof setTimeout> | undefined;
  area.addEventListener('input', () => {
    fit();
    clearTimeout(timer);
    timer = setTimeout(edited, 250);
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
        canvas.hidden = events.length === 0;
        if (events.length) drawRoll(canvas, events);
      }
    },
    playing(on, at = null) {
      el.classList.toggle('playing', on);
      button.textContent = on ? '■ stop' : '▶ play';
      if (!canvas.hidden) drawRoll(canvas, events, on ? at : null);
    },
  };
}
