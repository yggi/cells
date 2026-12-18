// The site in a real browser (decision 137): Chromium, headless, through Playwright (installed on the machine, not a
// dependency). Not in verify: a check run by hand and quoted on the pull request, after `npm run site:build`.
//
//   node --experimental-strip-types --no-warnings tools/site-browser.ts [--seconds 2] [--shots <dir>] [route…]
//
// For each route (every page of the site where none is given: the README, the tutorial, the pieces, the fragments, the
// decisions, each piece, each fragment, each decision and each language page; on the reference, an example opened), it opens the page and counts its blocks, those that play and those that don't, and what the compiler
// said; then it plays the first block that plays for `--seconds`, edits it while it plays, moves a slider of it, and reads the shell's counts
// (frames played, late quanta). A page error, a page whose first block plays nothing, or a late quantum is a failure.
// With `--shots`, a screenshot of each page's top goes there. It serves .site/ from localhost (a worklet needs it).
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';

const arg = (name: string, fallback: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1]! : fallback;
};
const SECONDS = Number(arg('seconds', '2'));
const SHOTS = arg('shots', '');
const given = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && !all[i - 1]?.startsWith('--'));

const ROOT = join(process.cwd(), '.site');
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const path = normalize(join(ROOT, url.pathname === '/' ? 'index.html' : url.pathname));
  if (!path.startsWith(ROOT)) return (res.writeHead(404), res.end());
  try {
    const body = readFileSync(path);
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    (res.writeHead(404), res.end());
  }
});
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
const port = (server.address() as { port: number }).port;

/** What the check needs of Playwright's page (the machine's Playwright: not a dependency, so not its types). */
interface Page {
  on(event: 'pageerror', listener: (e: Error) => void): void;
  goto(url: string): Promise<unknown>;
  waitForTimeout(ms: number): Promise<void>;
  waitForFunction(f: () => unknown): Promise<unknown>;
  evaluate<R>(f: () => R | Promise<R>): Promise<R>;
  click(selector: string): Promise<void>;
  type(selector: string, text: string): Promise<void>;
  screenshot(o: { path: string }): Promise<unknown>;
}
interface Browser {
  newPage(o: { viewport: { width: number; height: number } }): Promise<Page>;
  close(): Promise<void>;
}
// (by a name knip doesn't read as a dependency)
const name = 'playwright';
const { chromium } = createRequire(import.meta.url)(name) as { chromium: { launch(o: { args: string[] }): Promise<Browser> } };
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(e.message));
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const routes = given.length
  ? given
  : await (async () => {
      const found = ['#/', '#/tutorial', '#/pieces', '#/fragments', '#/decisions'];
      for (const list of ['#/', '#/pieces', '#/fragments', '#/decisions']) {
        await page.goto(`http://localhost:${port}/${list}`);
        await page.waitForFunction(() => !document.querySelector('.loading') && !document.querySelector('.cell-slot'));
        found.push(
          ...(await page.evaluate(() =>
            [...document.querySelectorAll('a[href^="#/piece/"], a[href^="#/fragment/"], a[href^="#/decision/"], nav a[href^="#/language/"]')].map((a) => a.getAttribute('href')!),
          )),
        );
      }
      return found;
    })();

interface Seen {
  readonly blocks: number;
  readonly silent: number;
  readonly errors: number;
  readonly played: number | null;
  readonly late: number | null;
  /** Of those, the late quanta after the edit: the worker compiling the edited text while it plays. */
  readonly lateAtEdit?: number;
}
let failed = 0;
for (const route of [...new Set(routes)]) {
  const before = errors.length;
  await page.goto(`http://localhost:${port}/${route}`);
  await page.waitForFunction(() => !document.querySelector('.loading') && !document.querySelector('.cell-slot'));
  // (the reference's examples are lines of code until one is opened: the first opened, and stopped, to be a block)
  if (route === '#/language/reference') await page.waitForFunction(() => !!document.querySelector('button.try'));
  if (await page.evaluate(() => !!document.querySelector('button.try'))) {
    // (examples opened until one plays: some show a form that reads a cell the line doesn't write)
    for (let i = 0; i < 10 && !(await page.evaluate(() => !!document.querySelector('figure.cell.playing'))); i++) {
      await page.click('button.try');
      await page.waitForTimeout(1000);
    }
    if (await page.evaluate(() => !!document.querySelector('figure.cell.playing'))) await page.click('figure.cell.playing button.play');
  }
  const counts = await page.evaluate(() => ({
    blocks: document.querySelectorAll('figure.cell').length,
    silent: document.querySelectorAll('figure.cell button.play:disabled').length,
    errors: document.querySelectorAll('figure.cell li.said-error').length,
  }));
  let seen: Seen = { ...counts, played: null, late: null };
  let moved = false;
  if (counts.blocks > counts.silent) {
    const read = () => page.evaluate(() => (globalThis as unknown as { cellsSite: { stats(): Promise<{ played: number; late: number } | null> } }).cellsSite.stats());
    const was = (await read()) ?? { played: 0, late: 0 };
    await page.click('figure.cell button.play:not(:disabled)');
    await page.waitForTimeout((SECONDS * 1000) / 2);
    const mid = (await read()) ?? was;
    await page.type('figure.cell:has(button.play:not(:disabled)) textarea', ' ');
    await page.waitForTimeout((SECONDS * 1000) / 4);
    // (a slider of what plays, moved to its middle: a played free() set, or a knob turned, with no compile)
    moved = await page.evaluate(() => {
      const input =
        document.querySelector<HTMLInputElement>('figure.cell.playing .sliders input[type=range]') ??
        (location.hash.startsWith('#/piece/') ? document.querySelector<HTMLInputElement>('.sliders input[type=range]') : null);
      if (!input) return false;
      input.value = String((Number(input.min) + Number(input.max)) / 2);
      input.dispatchEvent(new Event('input'));
      return true;
    });
    await page.waitForTimeout((SECONDS * 1000) / 4);
    const s = (await read()) ?? { played: 0, late: 0 };
    seen = { ...seen, played: s.played - was.played, late: s.late - was.late, lateAtEdit: s.late - mid.late };
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `${route.replace(/[^\w]+/g, '_') || 'home'}.png`) });
    await page.click('figure.cell.playing button.play');
  }
  const bad = errors.length > before || (seen.played !== null && seen.played === 0) || (seen.late ?? 0) > 0;
  if (bad) failed++;
  console.log(
    `${bad ? 'FAIL' : 'ok  '} ${route}: ${seen.blocks} blocks, ${seen.silent} play nothing, ${seen.errors} errors said; played ${seen.played ?? '-'} frames, ${seen.late ?? '-'} late${moved ? ', a slider moved' : ''}${seen.late ? ` (${seen.lateAtEdit} after the edit)` : ''}${errors.length > before ? `; ${errors.slice(before).join(' / ')}` : ''}`,
  );
}
console.log(`${routes.length} pages, ${failed} failed`);
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
