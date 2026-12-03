/**
 * Silence, decision 070's: an amplitude below −100 dB is none. An event whose level stays below it everywhere is no event
 * (#943), whatever wrote the level: a level line at 0, or a sum that comes to a hair above it (`.9 + &bar * -.3` on a
 * 7/8's eighths, 1e-16). A note whose level rises from 0 is kept: it is its loudest point that is read.
 *
 * In a module that imports nothing, so the player (`realize.ts`) and S1's measure (`sameness.ts`, `HEARD.silent`) both
 * read it as they load: the two import each other through the parser, and a constant of the one read at the other's load
 * was not yet set when an entry point entered the cycle at `realize.ts` (`/inspect`, `/midi`, `/time`, #1001).
 */
export declare const SILENT = 0.00001;
