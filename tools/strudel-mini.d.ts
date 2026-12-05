// The one function the conformance test (I9, `src/engine/parser/strudel.test.ts`) reads of `@strudel/mini`, a dev
// dependency for tests only (AGPL-3.0-or-later; the owner, 2026-09-26, on yggi/jambot#7): no package imports it.
declare module '@strudel/mini' {
  interface Fraction {
    valueOf(): number;
    sub(other: Fraction): Fraction;
  }
  interface Hap {
    readonly whole: { readonly begin: Fraction; readonly end: Fraction };
    readonly value: unknown;
    hasOnset(): boolean;
  }
  export function mini(source: string): { queryArc(begin: number, end: number): Hap[] };
}
