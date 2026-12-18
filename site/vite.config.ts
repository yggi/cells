// The site's build (decision 137): `npm run site` serves it, `npm run site:build` writes it to .site/ for GitHub Pages.
// Relative paths, so it serves from any folder (yggi.github.io/cells/ or a preview's).
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'site',
  base: './',
  // (the language and its seed library are one chunk, ~430 kB gzipped; splitting it is a later rung's)
  build: { outDir: '../.site', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 2000 },
  worker: { format: 'es' },
  server: { fs: { allow: ['..'] } },
});
