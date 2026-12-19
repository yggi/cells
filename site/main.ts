/**
 * The site (decision 137): cells documenting itself. Every page is a Markdown file of the repository rendered: the
 * README, the language pages, the examples (the tutorial's pieces by tier among them) and the seed fragments; every
 * ```cells fence a block that plays. This is the shell: the navigation, the routes (the URL's hash, so the site is
 * static files) and the prose, at once; the language (`live.ts`) loads after it and fills the blocks in.
 */
import titles from 'virtual:titles';
import { languagePages } from './links';
import { escape, render } from './markdown';
import { decodeText } from './share';
import { THEME_KEY, themeOf, type Theme } from './theme';
import readme from '../README.md?raw';
import index from '../docs/INDEX.md?raw';

const LANGUAGE = Object.fromEntries(
  Object.entries(import.meta.glob<string>('../docs/language/*.md', { query: '?raw', import: 'default' })).map(([p, load]) => [/([\w-]+)\.md$/.exec(p)![1]!, load]),
);
const DECISIONS = Object.fromEntries(
  Object.entries(import.meta.glob<string>('../docs/decisions/*.md', { query: '?raw', import: 'default' })).map(([p, load]) => [/([\w-]+)\.md$/.exec(p)![1]!, load]),
);
const PAGES = languagePages(index, titles);

const main = document.querySelector<HTMLElement>('main')!;
const nav = document.querySelector<HTMLElement>('nav.pages')!;
const menu = document.querySelector<HTMLButtonElement>('button.menu')!;

let live: Promise<typeof import('./live')> | null = null;
const language = () => (live ??= import('./live'));

/** Which route is shown: a later route started while an earlier one waits on the language wins. */
let shown = 0;

async function route(): Promise<void> {
  const me = ++shown;
  if (live) (await live).stopAll();
  document.body.classList.remove('menu-open');
  const [whole = '/', anchor] = location.hash.replace(/^#/, '').split('#');
  const [path = '/', query = ''] = whole.split('?');
  const page = /^\/language\/([\w-]+)$/.exec(path)?.[1];
  const example = /^\/piece\/([\w-]+)$/.exec(path)?.[1];
  const fragment = /^\/fragment\/([\w-]+\/[\w-]+)$/.exec(path)?.[1];
  const shared = /^\/shared\/([\w-]+)$/.exec(path)?.[1];
  const decision = path === '/decisions' ? 'README' : /^\/decision\/(\d{3}-[\w-]+)$/.exec(path)?.[1];
  let found = true;
  if (path === '/' || path === '' || (page && LANGUAGE[page]) || (decision && DECISIONS[decision])) {
    const [markdown, file] = page
      ? [await LANGUAGE[page]!(), `docs/language/${page}.md`]
      : decision
        ? [await DECISIONS[decision]!(), `docs/decisions/${decision}.md`]
        : [readme, 'README.md'];
    if (me !== shown) return;
    main.innerHTML = render(markdown, file);
    const l = await language();
    if (me !== shown) return;
    l.samples(main, markdown);
    // (the reference's examples, each a line of code: ▶ beside each opens it as a block, playing)
    if (page === 'reference') l.examples(main);
  } else {
    main.innerHTML = '<p class="loading">loading the language…</p>';
    const l = await language();
    if (me !== shown) return;
    if (path === '/tutorial') l.tutorialPage(main);
    else if (path === '/pieces') l.piecesPage(main, new URLSearchParams(query).get('tag'));
    else if (path === '/fragments') l.fragmentsPage(main);
    else if (example) found = l.piece(main, example);
    else if (fragment) found = l.fragment(main, fragment);
    else if (shared) {
      const text = await decodeText(shared);
      if (me !== shown) return;
      if (text === null) found = false;
      else l.sharedPage(main, text);
    } else found = false;
  }
  if (!found) main.innerHTML = '<h1>Not here</h1><p><a href="#/">Back to the start</a>.</p>';
  for (const a of nav.querySelectorAll('a')) a.classList.toggle('here', a.getAttribute('href') === `#${path}`);
  document.title = `${main.querySelector('h1')?.textContent ?? 'cells'} · cells`;
  if (anchor) document.getElementById(anchor)?.scrollIntoView();
  else window.scrollTo(0, 0);
}

nav.innerHTML =
  '<a href="#/tutorial">Tutorial</a><a href="#/pieces">Pieces</a><a href="#/fragments">Fragments</a><a href="#/language/reference">Reference</a><a href="#/decisions">Decisions</a><span class="heading">The language</span>' +
  PAGES.filter((p) => p.slug !== 'reference')
    .map((p) => `<a href="#/language/${p.slug}">${escape(p.title)}</a>`)
    .join('');
/** Wire the header's switch: it shows the theme it switches to, and keeps the choice. */
function themeSwitch(button: HTMLButtonElement): void {
  const system = matchMedia('(prefers-color-scheme: dark)');
  const saved = (): string | null => {
    try {
      return localStorage.getItem(THEME_KEY);
    } catch {
      return null;
    }
  };
  const label = () => {
    const next = themeOf(saved(), system.matches) === 'dark' ? 'light' : 'dark';
    button.textContent = next === 'dark' ? '☾' : '☀';
    button.title = button.ariaLabel = `${next} theme`;
  };
  button.addEventListener('click', () => {
    const next: Theme = themeOf(saved(), system.matches) === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // (a browser that keeps nothing switches for this page only)
    }
    label();
  });
  system.addEventListener('change', label);
  label();
}

menu.addEventListener('click', () => document.body.classList.toggle('menu-open'));
themeSwitch(document.querySelector<HTMLButtonElement>('button.theme')!);
window.addEventListener('hashchange', () => void route());
void route();
// (for a check in a browser: what the shell has played; tools/site-browser.ts reads it)
Object.assign(globalThis, { cellsSite: { stats: async () => (live ? (await live).stats() : null) } });
