/// <reference types="vite/client" />

/** Each language page's title by its slug (`vite.config.ts`). */
declare module 'virtual:titles' {
  const titles: Readonly<Record<string, string>>;
  export default titles;
}

/** What the navigation lists before any page loads: the reference's sections, the tutorial's pieces (`vite.config.ts`). */
declare module 'virtual:outline' {
  const outline: { readonly reference: readonly { readonly slug: string; readonly title: string }[]; readonly tutorial: readonly string[] };
  export default outline;
}
