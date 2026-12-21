/**
 * The loudness check (#1215): each example measured, and the gain that brings it to the library's loudness written into its
 * file's frontmatter as `trim:`, where a player reads it (`pieceMeta(file).trim`, `CompileOptions.trim`), as ReplayGain
 * writes a track's gain beside it. A piece's `postgain=` is then its own choice, not a number a check found.
 *
 *   npm run loudness -- [--write] [<key>...]
 *
 * Every example where no key is given. It prints each one's written trim, the trim it measures and how far apart they are
 * in dB; `--write` writes the measured trim where it is more than `STALE_DB` from the written one, or where the written
 * one takes the peak past `CEILING` (and leaves it out where it comes to 1). `loudness.slow.test.ts` fails when an example's written trim is stale.
 *
 * The convention (display.md): over the first `SECONDS` of the piece at its own level (its card's master, trim 1), about
 * `TARGET_RMS` average and a peak under `CEILING`; a piece that can't have both, like a crushed big beat, keeps the peak.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { pieceAudio } from '../src/engine/audioexport';
import { compileSource } from '../src/engine/compile';
import { EXAMPLES } from '../src/engine/examples';
import { pieceMeta } from '../src/engine/parser';
import { codeShifts } from '../src/engine/program';
import { resolveSeed } from '../src/repository/library';

/** The library's average loudness, dB RMS below full scale: the median of the examples when the convention was set. */
export const TARGET_RMS = -24;
/** The highest a peak may reach, dB below full scale. */
export const CEILING = -1;
/** How much of a piece is measured, from its start (s): long enough for a groove's sections, short enough for every example. */
export const SECONDS = 30;
/** How far a written trim may be from a measured one before it is stale, in dB. */
export const STALE_DB = 0.5;

/** A gain to three figures, as the frontmatter writes numbers (`writePiece`): `0.412`, `1.6`, `12.6`. */
export const written = (gain: number): string => String(Number(gain.toPrecision(3)));

/**
 * The trim a loudness asks for: to the target average, unless that takes the peak past the ceiling; where the ceiling
 * decides, rounded down, so the peak stays under it as written (#1204).
 */
export function trimFor(rms: number, peak: number): number {
  if (!Number.isFinite(rms) || !Number.isFinite(peak)) return 1;
  const average = 10 ** ((TARGET_RMS - rms) / 20);
  const ceiling = 10 ** ((CEILING - peak) / 20);
  if (average <= ceiling) return Number(average.toPrecision(3));
  const step = 10 ** (Math.floor(Math.log10(ceiling)) - 2);
  return Number((Math.floor(ceiling / step + 1e-9) * step).toPrecision(3));
}

/** Whether a trim written is stale: more than `STALE_DB` from the one measured, or taking the peak past the ceiling (#1204). */
export const stale = (trim: number, measured: { readonly trim: number; readonly peak: number }): boolean =>
  apart(trim, measured.trim) > STALE_DB || 20 * Math.log10(trim) + measured.peak > CEILING;

/** Two gains apart, in dB. */
export const apart = (a: number, b: number): number => Math.abs(20 * Math.log10(a / b));

/** An example measured at trim 1: its loudness and the trim it asks for. */
export function measure(key: string): { rms: number; peak: number; trim: number } {
  const example = EXAMPLES[key as keyof typeof EXAMPLES];
  if (!example) throw new Error(`no example ${key}`);
  const r = compileSource(example.source, undefined, { resolve: resolveSeed });
  const { rms, peak } = pieceAudio(r, codeShifts(r), { seconds: SECONDS }).loudness;
  return { rms, peak, trim: trimFor(rms, peak) };
}

/** A piece file with its frontmatter's `trim:` set (left out where it is 1), every other line as it was. */
export function withTrim(file: string, trim: number): string {
  const lines = file.split('\n');
  const end = lines.indexOf('---', 1);
  if (lines[0] !== '---' || end < 0) throw new Error('a piece file starts with its frontmatter, between two lines ---');
  const head = lines.slice(1, end).filter((l) => !l.startsWith('trim:'));
  // (before the lockfile's lists, which run to the end of the frontmatter, else last)
  const at = head.findIndex((l) => /^(uses|answers):/.test(l));
  if (trim !== 1) head.splice(at < 0 ? head.length : at, 0, `trim: ${written(trim)}`);
  return ['---', ...head, ...lines.slice(end)].join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const argv = process.argv.slice(2);
  const write = argv.includes('--write');
  for (const a of argv) if (a.startsWith('--') && a !== '--write') throw new Error(`unknown flag ${a}`);
  const keys = argv.filter((a) => !a.startsWith('--'));
  for (const key of keys.length ? keys : Object.keys(EXAMPLES)) {
    const { rms, peak, trim } = measure(key);
    const now = pieceMeta(EXAMPLES[key as keyof typeof EXAMPLES].file)?.trim ?? 1;
    const off = apart(trim, now);
    const old = stale(now, { trim, peak });
    console.log(`${key}: ${rms.toFixed(2)} dB, peak ${peak.toFixed(2)} dB; trim ${written(now)}, measured ${written(trim)} (${off.toFixed(2)} dB)${old ? ' stale' : ''}`);
    if (write && old) {
      const path = join(import.meta.dirname, '..', 'examples', `${key}.md`);
      writeFileSync(path, withTrim(readFileSync(path, 'utf8'), trim));
    }
  }
}
