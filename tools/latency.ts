// The Android latency page (tools/latency/, #1091) served from localhost, and checked headless. Not in verify: Playwright
// is the machine's, not a dependency, as for tools/shell-browser.ts.
//
//   node --experimental-transform-types --no-warnings --import ./tools/node-ts.mjs tools/latency.ts [--port 8124]
//     serves the page at http://localhost:8124/tools/latency/ (a phone reaches it as localhost through
//     `adb reverse tcp:8124 tcp:8124`: a worklet needs HTTPS or localhost)
//   … tools/latency.ts --check [--minutes 0.25] [--rings 40,80]
//     runs the page in headless Chromium (a fake microphone, the screen-off phases asked for but not waited for) and prints its report
//
// Any static host over HTTPS serves the page too, as the repository holds it: it reads dist/ beside it.
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';

const arg = (name: string, fallback: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1]! : fallback;
};
const CHECK = process.argv.includes('--check');
const PORT = Number(arg('port', CHECK ? '0' : '8124'));
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
/** What it serves: the page and the shell as a host receives it. */
const SERVED = [join(process.cwd(), 'tools', 'latency') + sep, join(process.cwd(), 'dist') + sep];

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (url.pathname === '/') return (res.writeHead(302, { location: '/tools/latency/' }), res.end());
  const path = normalize(join(process.cwd(), url.pathname.endsWith('/') ? `${url.pathname}index.html` : url.pathname));
  if (!SERVED.some((s) => path.startsWith(s))) return (res.writeHead(404), res.end());
  try {
    const body = readFileSync(path);
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    (res.writeHead(404), res.end());
  }
});
await new Promise<void>((r) => server.listen(PORT, '127.0.0.1', r));
const port = (server.address() as { port: number }).port;
const page = `http://localhost:${port}/tools/latency/`;

if (!CHECK) console.log(`the page: ${page} (Ctrl-C stops it)`);
else {
  /** What the check needs of Playwright (the machine's: not a dependency, so not its types). */
  interface Page {
    on(event: 'console', listener: (m: { text(): string }) => void): void;
    on(event: 'pageerror', listener: (e: Error) => void): void;
    goto(url: string): Promise<unknown>;
    click(selector: string): Promise<void>;
    waitForFunction(f: () => unknown): Promise<unknown>;
    evaluate<R>(f: () => R): Promise<R>;
  }
  interface Browser {
    newContext(o: { permissions: string[] }): Promise<{ newPage(): Promise<Page> }>;
    close(): Promise<void>;
  }
  // (by a name knip doesn't read as a dependency)
  const name = 'playwright';
  const { chromium } = createRequire(import.meta.url)(name) as { chromium: { launch(o: { args: string[] }): Promise<Browser> } };
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const tab = await (await browser.newContext({ permissions: ['microphone'] })).newPage();
  tab.on('console', (m) => console.log('page:', m.text()));
  tab.on('pageerror', (e) => console.log('page error:', e.message));
  const minutes = Number(arg('minutes', '0.25'));
  await tab.goto(`${page}?auto&screenoff&minutes=${minutes}&rings=${arg('rings', '40,80')}`);
  await tab.waitForFunction(() => (window as unknown as { ready?: boolean }).ready);
  await tab.click('#start');
  // (polled: the page runs for minutes, longer than a wait of Playwright's own may)
  type Done = { measured?: unknown; failed?: string };
  const until = Date.now() + (minutes * 4 * 60 + 120) * 1000;
  while (Date.now() < until && !(await tab.evaluate(() => Boolean((window as unknown as Done).measured ?? (window as unknown as Done).failed))))
    await new Promise((r) => setTimeout(r, 1000));
  const failed = await tab.evaluate(() => (window as unknown as Done).failed);
  if (failed) {
    console.log(`the page stopped: ${failed}`);
    process.exitCode = 1;
  } else console.log(await tab.evaluate(() => (document.getElementById('report') as HTMLTextAreaElement).value));
  await browser.close();
  server.close();
}
