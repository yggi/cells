/**
 * Migrate (decision 049, #156): a text written for an earlier version of the language, its retired forms rewritten as the
 * language writes them now, each rewrite playing the same notes (`rewriteAll`). Its witnesses are pairs of texts in
 * `fixtures/migrations/<rule>/`.
 *
 * Before 1.0.0 the language keeps few retired forms: a form that retires is an error, not a warning, and no rule rewrites
 * it (the owner on #643, 2026-11-22: "the real job of migrate begins with 1.0.0. before that, we throw out anything old"),
 * unless the owner rules a release of grace for a form a frontend writes. One holds one today: `readhead` (#782, the owner
 * on 2026-12-03), a tape's read head written `play=&tape`, which Cell studio's tests and gallery write, read for a release
 * with a warning and rewritten as `read=&tape`; then the old spelling is an error, and the rule goes.
 *
 * Normalise runs Migrate's rules before its own (decision 049's order, Migrate, then Normalise). Pure.
 */
import { rewriteAll, ROUNDS, type Find, type Rewrite } from '../rewrite';
import type { CompileOptions } from '../program';
import { readHeads } from './readhead';

/** The rules a migration is found by. */
export type MigrationRule = 'readhead';
export type Migration = Rewrite<MigrationRule>;

/** Every migration a text has. */
export const migrations =
  (_options: CompileOptions = {}): Find =>
  (source, result): Migration[] => [...readHeads(source, result)];

/** A text with every retired form written as it is now, one rewrite at a time, each playing the same notes; the steps are what each did. */
export const migrate = (source: string, options: CompileOptions = {}): { source: string; steps: string[] } => rewriteAll(source, migrations(options), ROUNDS, options);
