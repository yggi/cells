// The site's build (decision 137): `npm run site` serves it, `npm run site:build` writes it to .site/ for GitHub Pages.
// Relative paths, so it serves from any folder (yggi.github.io/cells/ or a preview's).
import { readFileSync, readdirSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { titleOf } from './links';
import { referenceOf } from './reference';

/** `virtual:titles`: each language page's title by its slug, so the navigation needs no page loaded. */
function titles(): Plugin {
  const id = 'virtual:titles';
  return {
    name: 'cells-titles',
    resolveId: (source) => (source === id ? `\0${id}` : null),
    load(resolved) {
      if (resolved !== `\0${id}`) return null;
      const dir = new URL('../docs/language/', import.meta.url);
      const out = Object.fromEntries(readdirSync(dir).map((f) => [f.replace(/\.md$/, ''), titleOf(readFileSync(new URL(f, dir), 'utf8')) ?? f]));
      return `export default ${JSON.stringify(out)};`;
    },
  };
}

/**
 * `virtual:outline`: what the navigation lists before any page is loaded: the syntax reference's sections, each a page,
 * by slug and title, and the examples that are the tutorial's pieces (a file with a `tier:`).
 */
function outline(): Plugin {
  const id = 'virtual:outline';
  return {
    name: 'cells-outline',
    resolveId: (source) => (source === id ? `\0${id}` : null),
    load(resolved) {
      if (resolved !== `\0${id}`) return null;
      const { sections } = referenceOf(readFileSync(new URL('../docs/language/reference.md', import.meta.url), 'utf8'));
      const examples = new URL('../examples/', import.meta.url);
      const tutorial = readdirSync(examples)
        .filter((f) => f.endsWith('.md') && /^tier: \d+$/m.test(readFileSync(new URL(f, examples), 'utf8')))
        .map((f) => f.replace(/\.md$/, ''));
      return `export default ${JSON.stringify({ reference: sections.map((s) => ({ slug: s.slug, title: s.title })), tutorial })};`;
    },
  };
}

export default defineConfig({
  root: 'site',
  base: './',
  plugins: [titles(), outline()],
  // (the language and its seed library are one chunk, loaded after the page's prose, and again in the worker)
  build: { outDir: '../.site', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 1500 },
  worker: { format: 'es' },
  server: { fs: { allow: ['..'] } },
});
