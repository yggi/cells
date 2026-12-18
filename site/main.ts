/**
 * The site (decision 137): cells documenting itself. Every page is a Markdown file of the repository rendered: the
 * README, the language pages, and the examples, the tutorial's pieces by tier among them; every ```cells fence a
 * block that plays (`block.ts`). Routes are the URL's hash, so the site is static files on GitHub Pages.
 */
import { marked, type Tokens } from 'marked';
import { EXAMPLE_FILES } from '../src/engine/examples.generated';
import { createBlock, type Block } from './block';
import { heardAt, play, stats, stop, swap } from './player';
import { blocksOf, hearPiece, hearSample, languagePages, linkTo, listed, slug, tutorial, withoutFrontmatter, type Heard } from './pages';
import readme from '../README.md?raw';
import index from '../docs/INDEX.md?raw';

const LANGUAGE: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob<string>('../docs/language/*.md', { query: '?raw', import: 'default', eager: true })).map(([p, text]) => [/([\w-]+)\.md$/.exec(p)![1]!, text]),
);
const PAGES = languagePages(index, LANGUAGE);
const TUTORIAL = tutorial(EXAMPLE_FILES);

const main = document.querySelector<HTMLElement>('main')!;
const nav = document.querySelector<HTMLElement>('nav.pages')!;

/** The block playing now, and how to hear the text it plays as edited. */
let current: { readonly block: Block; readonly text: () => string | null } | null = null;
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
  if (failed) return void block.show({ events: null, said: [{ severity: 'error', message: failed, line: 0 }], note: '', playable: true });
  current = { block, text };
  follow();
}

async function edited(block: Block, text: () => string | null): Promise<void> {
  if (current?.block !== block) return;
  const t = text();
  if (t !== null) await swap(t);
}

const NOTE: Record<NonNullable<Heard['via']>, string> = { alone: '', piece: '', audition: 'heard with a tempo, a key and a voice added' };

/** A page's Markdown as HTML, its links routed, its cells fences left as places for blocks. */
function render(markdown: string, path: string): string {
  const renderer = new marked.Renderer();
  renderer.code = ({ text, lang }: Tokens.Code) =>
    lang === 'cells' ? '<div class="cell-slot"></div>' : `<pre><code>${text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</code></pre>`;
  renderer.heading = function ({ tokens, depth }: Tokens.Heading) {
    const inner = this.parser.parseInline(tokens);
    return `<h${depth} id="${slug(inner)}">${inner}</h${depth}>`;
  };
  const link = renderer.link.bind(renderer);
  renderer.link = (token: Tokens.Link) => link({ ...token, href: linkTo(token.href, path) });
  return marked.parse(markdown, { renderer, async: false });
}

/** Render a page whose fences are samples, each heard alone. */
function samples(markdown: string, path: string): void {
  main.innerHTML = render(withoutFrontmatter(markdown), path);
  const slots = [...main.querySelectorAll('.cell-slot')];
  blocksOf(markdown).forEach((code, i) => {
    let heard: Heard = hearSample(code);
    const text = () => heard.text;
    const block: Block = createBlock(
      code,
      () => {
        heard = hearSample(block.value());
        show();
        void edited(block, text);
      },
      () => void toggle(block, text),
    );
    const show = () =>
      block.show({ events: heard.events, said: heard.said, note: heard.via ? NOTE[heard.via] : 'shows a form; plays nothing alone', playable: heard.text !== null });
    slots[i]?.replaceWith(block.el);
    show();
  });
}

/** Render an example: its fences one piece, ▶ on any of them plays it, an edit in one is heard in the whole. */
function piece(key: string): void {
  const file = EXAMPLE_FILES[key];
  if (file === undefined) return missing();
  const entry = listed(key, file);
  const tier = entry.tier ? TUTORIAL[entry.tier - 1] : undefined;
  const siblings = tier?.pieces ?? [];
  const at = siblings.findIndex((p) => p.key === key);
  const step = (p: (typeof siblings)[number] | undefined, label: string) => (p ? `<a href="#/piece/${p.key}">${label} ${escape(p.title)}</a>` : '<span></span>');
  const head = `<p class="crumbs">${tier ? `<a href="#/tutorial">Tutorial</a> · <a href="#/tutorial#tier-${tier.n}">tier ${tier.n}: ${escape(tier.name)}</a>` : '<a href="#/tutorial">Pieces</a>'}</p><h1>${escape(entry.title)}</h1>${entry.description ? `<p class="lede">${escape(entry.description)}</p>` : ''}`;
  main.innerHTML =
    head + render(withoutFrontmatter(file), `examples/${key}.md`) + (tier ? `<p class="steps">${step(siblings[at - 1], '←')}${step(siblings[at + 1], '→')}</p>` : '');
  const slots = [...main.querySelectorAll('.cell-slot')];
  const codes = blocksOf(file);
  const blocks: Block[] = [];
  let heard = hearPiece(codes);
  const text = () => heard.text;
  const showAll = () =>
    blocks.forEach((b, i) =>
      b.show({ events: i === 0 ? heard.events : null, said: heard.said[i] ?? [], note: i === 0 && codes.length > 1 ? `one piece in ${codes.length} blocks` : '', playable: true }),
    );
  codes.forEach((code, i) => {
    const block: Block = createBlock(
      code,
      () => {
        heard = hearPiece(blocks.map((b) => b.value()));
        showAll();
        if (current && blocks.includes(current.block)) void swap(heard.text);
      },
      () => void toggle(block, text),
    );
    blocks.push(block);
    slots[i]?.replaceWith(block.el);
  });
  showAll();
}

/** The tutorial: its tiers, each with what it introduces and its pieces. */
function tutorialPage(): void {
  main.innerHTML =
    '<h1>Tutorial</h1>' +
    TUTORIAL.map(
      (t) =>
        `<section><h2 id="tier-${t.n}">${t.n} · ${escape(t.name)}</h2><p class="concept">${escape(t.concept)}</p><ol class="pieces">${t.pieces
          .map((p) => `<li><a href="#/piece/${p.key}">${escape(p.title)}</a>${p.description ? ` <span>${escape(p.description)}</span>` : ''}</li>`)
          .join('')}</ol></section>`,
    ).join('');
}

function missing(): void {
  main.innerHTML = '<h1>Not here</h1><p><a href="#/">Back to the start</a>.</p>';
}

function escape(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function route(): void {
  if (current) void toggle(current.block, current.text);
  const [path = '/', anchor] = location.hash.replace(/^#/, '').split('#');
  const language = /^\/language\/([\w-]+)$/.exec(path);
  const example = /^\/piece\/([\w-]+)$/.exec(path);
  if (path === '/' || path === '') samples(readme, 'README.md');
  else if (path === '/tutorial') tutorialPage();
  else if (example) piece(example[1]!);
  else if (language && LANGUAGE[language[1]!] !== undefined) samples(LANGUAGE[language[1]!]!, `docs/language/${language[1]}.md`);
  else missing();
  for (const a of nav.querySelectorAll('a')) a.classList.toggle('here', a.getAttribute('href') === `#${path}`);
  document.title = `${main.querySelector('h1')?.textContent ?? 'cells'} · cells`;
  if (anchor) document.getElementById(anchor)?.scrollIntoView();
  else window.scrollTo(0, 0);
}

nav.innerHTML = '<a href="#/tutorial">Tutorial</a>' + PAGES.map((p) => `<a href="#/language/${p.slug}">${escape(p.title)}</a>`).join('');
window.addEventListener('hashchange', route);
// (for a check in a browser: what the shell has played; tools/site-browser.ts reads it)
Object.assign(globalThis, { cellsSite: { stats } });
route();
