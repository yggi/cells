// The Android latency page's worker (#1091): the host shell's worker as a host writes it, one line, from dist/.
import { serve } from '../../dist/web/worker.js';
import { resolveSeed } from '../../dist/repository/library.js';

serve(self, { resolve: resolveSeed });
