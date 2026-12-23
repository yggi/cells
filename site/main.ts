/**
 * The site (decision 137): cells documenting itself. Every page is a Markdown file of the repository rendered: the
 * README, the language pages, the examples (the tutorial's pieces by tier among them) and the seed fragments; every
 * ```cells fence a block that plays. This is the shell: the navigation, the routes (the URL's hash, so the site is
 * static files) and the prose, at once; the language (`live.ts`) loads after it and fills the blocks in.
 */
import outline from 'virtual:outline';
import titles from 'virtual:titles';
import { languagePages } from './links';
import { escape, render } from './markdown';
import { referenceIndex, referenceOf, sectionAt, sectionPage } from './reference';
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
const PAGES = languagePages(index, titles).filter((p) => p.slug !== 'reference');
const REFERENCE = LANGUAGE['reference']!;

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
  const section = /^\/reference(?:\/([\w-]+))?$/.exec(path);
  // (the reference was one page: its old address lands on its front page)
  if (path === '/language/reference') return void location.replace('#/reference');
  const decision = path === '/decisions' ? 'README' : /^\/decision\/(\d{3}-[\w-]+)$/.exec(path)?.[1];
  let found = true;
  if (section) {
    const ref = referenceOf(await REFERENCE());
    if (me !== shown) return;
    const at = section[1] ? sectionAt(ref.sections, section[1]) : undefined;
    const markdown = at ? sectionPage(at, ref.sections, titles) : referenceIndex(ref);
    main.innerHTML = render(markdown, 'docs/language/reference.md');
    if (at) {
      // (its examples are blocks: the language fills them in)
      const l = await language();
      if (me !== shown) return;
      l.examples(main, markdown);
      l.taught(main, `#/reference/${at.slug}`);
    }
    found = !section[1] || !!at;
  } else if (path === '/' || path === '' || (page && LANGUAGE[page] && page !== 'reference') || (decision && DECISIONS[decision])) {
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
    l.taught(main, `#${path}`);
  } else {
    main.innerHTML = '<p class="loading">loading the language…</p>';
    const l = await language();
    if (me !== shown) return;
    if (path === '/tutorial') l.tutorialPage(main);
    else if (path === '/pieces') l.piecesPage(main, new URLSearchParams(query).get('tag'));
    else if (path === '/fragments') l.fragmentsPage(main);
    else if (example) found = l.piece(main, example);
    else if (fragment) {
      found = l.fragment(main, fragment);
      l.taught(main, `#${path}`);
    } else if (shared) {
      const text = await decodeText(shared);
      if (me !== shown) return;
      if (text === null) found = false;
      else l.sharedPage(main, text);
    } else found = false;
  }
  if (!found) main.innerHTML = '<h1>Not here</h1><p><a href="#/">Back to the start</a>.</p>';
  const here = `#${navOf(path)}`;
  for (const a of nav.querySelectorAll('a')) {
    a.classList.toggle('here', a.getAttribute('href') === here);
    if (a.getAttribute('href') === here) a.scrollIntoView({ block: 'nearest' });
  }
  document.title = `${main.querySelector('h1')?.textContent ?? 'cells'} · cells`;
  if (anchor) document.getElementById(anchor)?.scrollIntoView();
  else window.scrollTo(0, 0);
}

/** The navigation's entry for a route: its own, or the list it is one of (a piece's, a fragment's, a decision's). */
function navOf(path: string): string {
  const piece = /^\/piece\/([\w-]+)$/.exec(path)?.[1];
  if (piece) return TUTORIAL_PIECES.has(piece) ? '/tutorial' : '/pieces';
  if (path.startsWith('/fragment/')) return '/fragments';
  if (path.startsWith('/decision/')) return '/decisions';
  return path === '' ? '/' : path;
}
/** The examples that are the tutorial's pieces. */
const TUTORIAL_PIECES = new Set(outline.tutorial);

const link = (href: string, title: string) => `<a href="#${href}">${escape(title)}</a>`;
const group = (title: string, links: readonly string[]) => `<section><h2>${escape(title)}</h2>${links.join('')}</section>`;
// (the outline: the introduction, the language, the examples, the reference)
nav.innerHTML =
  link('/', 'Introduction') +
  group(
    'Language',
    PAGES.map((p) => link(`/language/${p.slug}`, p.title)),
  ) +
  group('Examples', [link('/tutorial', 'Tutorial'), link('/pieces', 'Pieces'), link('/fragments', 'Fragments')]) +
  group('Reference', [link('/reference', 'Syntax reference'), ...outline.reference.map((s) => link(`/reference/${s.slug}`, s.title)), link('/decisions', 'Decisions')]);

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

// (on a phone the navigation is a drawer: the menu opens it, the scrim, Escape or a page chosen closes it)
menu.addEventListener('click', () => document.body.classList.toggle('menu-open'));
document.querySelector('.scrim')!.addEventListener('click', () => document.body.classList.remove('menu-open'));
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') document.body.classList.remove('menu-open');
});
themeSwitch(document.querySelector<HTMLButtonElement>('button.theme')!);
window.addEventListener('hashchange', () => void route());
void route();
// (for a check in a browser: what the shell has played; tools/site-browser.ts reads it)
Object.assign(globalThis, { cellsSite: { stats: async () => (live ? (await live).stats() : null) } });
