import { createPlayer } from '../src/engine/player';
import { controlsOf } from '../src/engine/addresses';
import { EXAMPLES } from '../src/engine/examples';
import { resolveSeed } from '../src/repository/library';
const kinds = new Map<string, string[]>();
for (const [key, ex] of Object.entries(EXAMPLES)) {
  const p = createPlayer({ compile: { resolve: resolveSeed } });
  if (!p.load(ex.source).ok) continue;
  p.render(32);
  const cs = controlsOf(p.result!, ex.source);
  for (const i of p.starts) {
    const c = cs.find((x) => x.index === i)!;
    const k = `${c.key}${c.unit ? ':' + c.unit : ''}`;
    kinds.set(k, [...(kinds.get(k) ?? []), `${key}.${c.address}`]);
  }
}
for (const [k, v] of [...kinds].sort((a, b) => b[1].length - a[1].length)) console.log(v.length, k, v.slice(0, 4).join(' '));
