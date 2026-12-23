/**
 * Where a link on a page of the site goes, and a heading's anchor (decision 137): no language here, so the page's
 * shell renders prose before the language has loaded.
 */
/** The repository's address, where a link the site doesn't render goes. */
const REPOSITORY = 'https://github.com/yggi/cells/blob/main/';

/** The syntax reference, a page of the site for each of its sections (`reference.ts`). */
const REFERENCE = 'docs/language/reference.md';

/**
 * Where a link on a page goes: a language page, an example or the README is a page of the site (`#/…`); anything else
 * in the repository is its file on GitHub; a link off the repository is left as it is. `page` is the linking file's
 * path in the repository.
 */
export function linkTo(href: string, page: string): string {
  if (/^[a-z]+:/i.test(href) || href.startsWith('#/')) return href;
  if (href.startsWith('#')) return `${routeOf(page) ?? ''}${href}`;
  const [path = '', anchor] = href.split('#');
  const parts = page.split('/').slice(0, -1);
  for (const p of path.split('/')) {
    if (p === '..') parts.pop();
    else if (p !== '.' && p !== '') parts.push(p);
  }
  const target = parts.join('/');
  if (target === REFERENCE) return anchor ? `#/reference/${anchor}` : '#/reference';
  const route = routeOf(target);
  if (route) return anchor ? `${route}#${anchor}` : route;
  return `${REPOSITORY}${target}${anchor ? `#${anchor}` : ''}`;
}

/** A repository file's page on the site, or null where the site doesn't render it. */
export function routeOf(path: string): string | null {
  if (path === 'README.md') return '#/';
  if (path === REFERENCE) return '#/reference';
  const language = /^docs\/language\/([\w-]+)\.md$/.exec(path);
  if (language) return `#/language/${language[1]}`;
  const example = /^examples\/([\w-]+)\.md$/.exec(path);
  if (example) return `#/piece/${example[1]}`;
  if (path === 'docs/decisions/README.md') return '#/decisions';
  const decision = /^docs\/decisions\/(\d{3}-[\w-]+)\.md$/.exec(path);
  if (decision) return `#/decision/${decision[1]}`;
  const fragment = /^fragments\/([\w-]+\/[\w-]+)\.md$/.exec(path);
  if (fragment) return `#/fragment/${fragment[1]}`;
  return null;
}

/** A heading's anchor as GitHub writes it, so the repository's own `#…` links land: its marks dropped, written or as HTML escapes them (`&#39;`). */
export function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/<[^>]*>/g, '')
    .replace(/&#?\w+;/g, '')
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .trim()
    .replace(/\s/g, '-');
}

/** A language page's title: its first heading, without code marks. */
export function titleOf(markdown: string): string | null {
  return /^# (.+)$/m.exec(markdown)?.[1]?.replace(/`/g, '') ?? null;
}

/** The language pages in the order docs/INDEX.md lists them, each with its title, by slug. */
export function languagePages(index: string, titles: Readonly<Record<string, string>>): { readonly slug: string; readonly title: string }[] {
  return [...index.matchAll(/^- \[language\/([\w-]+)\.md\]/gm)]
    .map((m) => m[1]!)
    .filter((s) => titles[s] !== undefined)
    .map((s) => ({ slug: s, title: titles[s]! }));
}
