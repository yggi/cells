/**
 * The site's live half (decision 137), loaded after the page's prose (`main.ts`): the language, the blocks it fills
 * the page's places with, and the pages that list the library (the tutorial, the pieces, the fragments). One block
 * plays at a time.
 */
import { EXAMPLE_FILES } from '../src/engine/examples.generated';
import { SEED_FILES } from '../src/repository/seed.generated';
import { createBlock, type Block } from './block';
import { escape, render } from './markdown';
import { fragmentsByFacet, hearFragment, hearPiece, hearSample, listed, pieces, tagsOf, tutorial, blocksOf, type Heard, type Listed, type Slider } from './pages';
import { heardAt, move, play, stats, stop, swap } from './player';

const TUTORIAL = tutorial(EXAMPLE_FILES);
const PIECES = pieces(EXAMPLE_FILES);

/** The block playing now, and how to hear the text it plays as edited. */
let current: { readonly block: Block; readonly text: () => string | null } | null = null;

/** Each block's sliders moved from where the text writes them: held into its next ▶, until its text changes. */
const held = new WeakMap<Block, Map<string, { readonly slider: Slider; readonly value: number }>>();
const keyOf = (s: Slider) => `${s.kind}:${s.target}`;
/** The block whose sliders a block's piece has (a piece's last block, for every block of it); a sample's its own. */
const owner = new WeakMap<Block, Block>();
const ownerOf = (b: Block) => owner.get(b) ?? b;

/** A block's sliders, at the text's values; a move heard where it plays, held where it doesn't yet. */
function sliders(block: Block, list: readonly Slider[]): void {
  held.set(block, new Map());
  block.sliders(list, (slider, value) => {
    held.get(block)!.set(keyOf(slider), { slider, value });
    if (current && ownerOf(current.block) === block) void move(slider.kind, slider.target, value);
  });
}
let frame = 0;

function follow(): void {
  if (!current) return;
  current.block.playing(true, heardAt());
  frame = requestAnimationFrame(follow);
}

async function toggle(block: Block, text: () => string | null): Promise<void> {
  const was = current;
  current?.block.playing(false);
  cancelAnimationFrame(frame);
  current = null;
  if (was?.block === block) return stop();
  const t = text();
  if (t === null) return;
  const failed = await play(t);
  if (failed) return void block.show({ events: null, page: null, said: [{ severity: 'error', message: failed, line: 0 }], note: '', playable: true });
  current = { block, text };
  for (const { slider, value } of held.get(ownerOf(block))?.values() ?? []) void move(slider.kind, slider.target, value);
  follow();
}

/** Silence whatever plays: a page left. */
export function stopAll(): void {
  if (current) void toggle(current.block, current.text);
}

/** What the shell has played, for a check in a browser (tools/site-browser.ts). */
export { stats };

const NOTE: Record<NonNullable<Heard['via']>, string> = { alone: '', piece: '', audition: 'heard with a tempo, a key and a voice added' };

/** Fill a page's places with its fences as samples, each heard alone (or through `audition`). */
export function samples(main: HTMLElement, markdown: string, hear: (code: string) => Heard & { readonly note?: string } = hearSample): void {
  const slots = [...main.querySelectorAll('.cell-slot')];
  blocksOf(markdown).forEach((code, i) => {
    let heard = hear(code);
    const text = () => heard.text;
    const show = () => {
      block.show({
        events: heard.events,
        page: heard.page,
        said: heard.said,
        note: heard.note ?? (heard.via ? NOTE[heard.via] : 'shows a form; plays nothing alone'),
        playable: heard.text !== null,
      });
      sliders(block, heard.sliders);
    };
    const block: Block = createBlock(
      code,
      () => {
        heard = hear(block.value());
        show();
        if (current?.block === block && heard.text !== null) void swap(heard.text);
      },
      () => void toggle(block, text),
    );
    slots[i]?.replaceWith(block.el);
    show();
  });
}

const tagLinks = (tags: readonly string[]) =>
  tags.map((t) => `<a class="tag" href="#/pieces?tag=${encodeURIComponent(t)}">${escape(t.replace(/^(genre|artist):/, ''))}</a>`).join('');

/** An example: its fences one piece, ▶ on any of them plays it, an edit in one is heard in the whole. */
export function piece(main: HTMLElement, key: string): boolean {
  const file = EXAMPLE_FILES[key];
  if (file === undefined) return false;
  const entry = listed(key, file);
  const tier = entry.tier ? TUTORIAL[entry.tier - 1] : undefined;
  const siblings = tier?.pieces ?? [];
  const at = siblings.findIndex((p) => p.key === key);
  const step = (p: Listed | undefined, label: string) => (p ? `<a href="#/piece/${p.key}">${label} ${escape(p.title)}</a>` : '<span></span>');
  const crumbs = tier ? `<a href="#/tutorial">Tutorial</a> · <a href="#/tutorial#tier-${tier.n}">tier ${tier.n}: ${escape(tier.name)}</a>` : '<a href="#/pieces">Pieces</a>';
  main.innerHTML =
    `<p class="crumbs">${crumbs}</p><h1>${escape(entry.title)}</h1>${entry.description ? `<p class="lede">${escape(entry.description)}</p>` : ''}<p class="tags">${tagLinks(entry.tags)}</p>` +
    render(file, `examples/${key}.md`) +
    (tier ? `<p class="steps">${step(siblings[at - 1], '←')}${step(siblings[at + 1], '→')}</p>` : '');
  const slots = [...main.querySelectorAll('.cell-slot')];
  const codes = blocksOf(file);
  const blocks: Block[] = [];
  let heard = hearPiece(codes);
  const text = () => heard.text;
  // (the piece's sliders under its last block, whichever block plays it)
  const showAll = () =>
    blocks.forEach((b, i) => {
      b.show({
        events: i === 0 ? heard.events : null,
        page: i === 0 ? heard.page : null,
        said: heard.said[i] ?? [],
        note: i === 0 && codes.length > 1 ? `one piece in ${codes.length} blocks` : '',
        playable: true,
      });
      sliders(b, i === blocks.length - 1 ? heard.sliders : []);
    });
  codes.forEach((code, i) => {
    const block: Block = createBlock(
      code,
      () => {
        heard = hearPiece(blocks.map((b) => b.value()));
        showAll();
        if (current && blocks.includes(current.block)) void swap(heard.text);
      },
      () => void toggle(block, text),
      { shared: () => blocks.map((b) => b.value()).join('\n') },
    );
    blocks.push(block);
    slots[i]?.replaceWith(block.el);
  });
  for (const b of blocks) owner.set(b, blocks[blocks.length - 1]!);
  showAll();
  return true;
}

/** The tutorial: its tiers, each with what it introduces and its pieces. */
export function tutorialPage(main: HTMLElement): void {
  main.innerHTML =
    '<h1>Tutorial</h1>' +
    TUTORIAL.map(
      (t) =>
        `<section><h2 id="tier-${t.n}">${t.n} · ${escape(t.name)}</h2><p class="concept">${escape(t.concept)}</p><ol class="pieces">${t.pieces
          .map((p) => `<li><a href="#/piece/${p.key}">${escape(p.title)}</a>${p.description ? ` <span>${escape(p.description)}</span>` : ''}</li>`)
          .join('')}</ol></section>`,
    ).join('');
}

/** Every example, its tags to filter by (`tag`: the one chosen, or null for all). */
export function piecesPage(main: HTMLElement, tag: string | null): void {
  const shown = tag ? PIECES.filter((p) => p.tags.includes(tag)) : PIECES;
  const kinds = tagsOf(PIECES).filter((k) => k.tags.length);
  main.innerHTML =
    `<h1>Pieces</h1><div class="filter">${kinds
      .map(
        (k) =>
          `<p><span class="kind">${k.kind}</span>${k.tags
            .map(
              (t) =>
                `<a class="tag${t.tag === tag ? ' here' : ''}" href="#/pieces${t.tag === tag ? '' : `?tag=${encodeURIComponent(t.tag)}`}">${escape(t.name)} <small>${t.n}</small></a>`,
            )
            .join('')}</p>`,
      )
      .join('')}</div>` +
    `<p class="count">${shown.length} of ${PIECES.length}${tag ? ` · <a href="#/pieces">all</a>` : ''}</p>` +
    `<ul class="gallery">${shown
      .map(
        (p) => `<li><a href="#/piece/${p.key}">${escape(p.title)}</a>${p.description ? `<span>${escape(p.description)}</span>` : ''}<p class="tags">${tagLinks(p.tags)}</p></li>`,
      )
      .join('')}</ul>`;
}

/** The seed library by facet. */
export function fragmentsPage(main: HTMLElement): void {
  const facets = fragmentsByFacet(SEED_FILES);
  main.innerHTML =
    `<h1>Fragments</h1><p class="filter">${facets.map((f) => `<a class="tag" href="#/fragments#${f.facet}">${f.facet} <small>${f.fragments.length}</small></a>`).join('')}</p>` +
    facets
      .map(
        (f) =>
          `<section><h2 id="${f.facet}">${f.facet}</h2><ul class="gallery">${f.fragments
            .map((x) => `<li><a href="#/fragment/${x.path}"><code>${escape(x.id)}</code></a><span>${escape(x.lede)}</span></li>`)
            .join('')}</ul></section>`,
      )
      .join('');
}

/** A seed fragment: its file, its block heard through `audition`, with what the host stood in for said. */
export function fragment(main: HTMLElement, path: string): boolean {
  const file = SEED_FILES[path];
  if (file === undefined) return false;
  const id = /^id: *(.+)$/m.exec(file)?.[1]?.trim() ?? path;
  const facet = path.split('/')[0]!;
  main.innerHTML =
    `<p class="crumbs"><a href="#/fragments">Fragments</a> · <a href="#/fragments#${facet}">${facet}</a></p><h1><code>${escape(id)}</code></h1>` +
    render(file, `fragments/${path}.md`);
  samples(main, file, (code) => {
    const h = hearFragment(code);
    const note = h.text === null ? (h.why ?? 'plays nothing alone') : h.fills.length ? `heard with stand-ins for ${h.fills.join(', ')}` : 'heard on a card of its own';
    return { ...h, note };
  });
  return true;
}

/** A text a link carried (`#/shared/…`): one block, heard as a sample is; its own link the same text again. */
export function sharedPage(main: HTMLElement, text: string): void {
  main.innerHTML = '<h1>A shared text</h1><p class="lede">Carried in its link: edit it, play it, pass it on.</p><div class="cell-slot"></div>';
  samples(main, '```cells\n' + text + '\n```\n');
}

/**
 * The reference's examples (`docs/language/reference.md`, each form's example the code that ends its line): a ▶ beside
 * each, which opens it in place as a block, heard as a sample is, and plays it.
 */
export function examples(main: HTMLElement): void {
  for (const code of main.querySelectorAll<HTMLElement>('li > code:last-child')) {
    const text = code.textContent ?? '';
    if (!text.startsWith('&') || code.nextSibling) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'try';
    button.title = 'open it as a block, and play it';
    button.textContent = '▶';
    button.addEventListener('click', () => {
      const slot = document.createElement('div');
      slot.className = 'cell-slot';
      button.remove();
      code.after(slot);
      const before = new Set(main.querySelectorAll('figure.cell'));
      samples(slot.parentElement!, '```cells\n' + text + '\n```\n');
      const block = [...main.querySelectorAll<HTMLElement>('figure.cell')].find((f) => !before.has(f));
      block?.querySelector<HTMLButtonElement>('button.play:not(:disabled)')?.click();
    });
    code.after(' ', button);
  }
}
