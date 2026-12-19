/**
 * The site's theme: light or dark as the reader's system is, until the header's switch (main.ts) picks one, which is
 * kept in localStorage under `THEME_KEY` (index.html applies it before the first paint; style.css reads `data-theme`).
 * No DOM here, so it is tested under Node.
 */
export type Theme = 'light' | 'dark';
export const THEME_KEY = 'cells-site-theme';

/** The theme shown: the reader's choice where they made one, else the system's. */
export const themeOf = (chosen: string | null, systemDark: boolean): Theme => (chosen === 'light' || chosen === 'dark' ? chosen : systemDark ? 'dark' : 'light');
