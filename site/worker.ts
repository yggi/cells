/**
 * The site's worker (decision 124): the player behind messages. Its `from` lines read the texts the page hands it
 * (`site:texts`, before the load that needs them): the page has read them already, compiling the same text, so the
 * worker holds neither the seed library nor the examples (decision 137 §13).
 */
import { serve, type WorkerScope } from '../web/worker';

const texts = new Map<string, string>();
// (a worker's scope, though the site's tsconfig types `self` as a page's; this listener first, so a load finds its texts)
const scope = self as unknown as WorkerScope;
scope.addEventListener('message', ({ data }) => {
  const m = data as { readonly type?: string; readonly texts?: readonly (readonly [string, string])[] };
  if (m.type === 'site:texts') for (const [id, text] of m.texts ?? []) texts.set(id, text);
});
serve(scope, { resolve: (id) => texts.get(id) ?? null });
