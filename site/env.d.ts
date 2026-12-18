/// <reference types="vite/client" />

/** Each language page's title by its slug (`vite.config.ts`). */
declare module 'virtual:titles' {
  const titles: Readonly<Record<string, string>>;
  export default titles;
}
