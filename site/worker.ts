/** The site's worker (decision 124): the player behind messages, its `from` lines read from the seed library. */
import { resolveSeed } from '../src/repository/library';
import { serve, type WorkerScope } from '../web/worker';

// (a worker's scope, though the site's tsconfig types `self` as a page's)
serve(self as unknown as WorkerScope, { resolve: resolveSeed });
