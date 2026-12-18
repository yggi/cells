// The site's build (decision 137): `npm run site` serves it, `npm run site:build` writes it to .site/ for GitHub Pages.
// Relative paths, so it serves from any folder (yggi.github.io/cells/ or a preview's).
import { readFileSync, readdirSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { titleOf } from './links';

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

export default defineConfig({
  root: 'site',
  base: './',
  plugins: [titles()],
  // (the language and its seed library are one chunk, loaded after the page's prose, and again in the worker)
  build: { outDir: '../.site', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 1500 },
  worker: { format: 'es' },
  server: { fs: { allow: ['..'] } },
});
