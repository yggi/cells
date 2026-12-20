/**
 * A fragment cored up to its signature (#590, decision 077 §2). A fragment alone doesn't play: its main parameter is a
 * hole, and it has no card, so S1 hears none of its rewrites. So it is cored in a host, `audition.ts`'s, with plain
 * stand-ins (a voice for every sound, no style):
 *  - each hole a stand-in: a sound a voice, a line a stepped line, a meter, a tempo or a key as a piece writes one;
 *  - each head played on a card, by its sort: a gate as itself, a line through a voice, a voice playing a line, a meter
 *    tapped, a table read;
 *  - the whole cored with the signature's names and the host's as its interface.
 * The host's lines are then taken off again: what is left is the fragment's core, its signature line as written, its
 * heads and parameters by name. Where no head plays in the host, or the host doesn't compile, the fragment is its own
 * core, and the reason says so. Pure.
 */
import { toCore, type CoreOptions } from '../engine/core';
import { declLine, deleteCell, splitComment } from '../engine/edit';
import { parse } from '../engine/parser';
import { readFrom } from '../engine/parser/use';
import { signatureOf } from '../engine/use';
import { withoutDeclarations } from './declarations';
import { headsOf, hosted, HOST, NO_HEAD } from './audition';

/**
 * The options of `coreFragment`: `toCore`'s, and what becomes of a line that takes from another fragment (#1201).
 * `standalone`: written in, its fragment's lines under the heads it takes and its arguments bound, so the core plays with
 * no library (a device's, decision 139). Otherwise the line stays as written, so a piece may give its own (`&bassV`, 065).
 */
export interface FragmentCoreOptions extends CoreOptions {
  readonly standalone?: boolean;
}

/** A fragment's core, and why it is the text as written where it is. */
export interface FragmentCore {
  readonly source: string;
  /** Why nothing was cored (no signature, no host that plays): absent where it was. */
  readonly why?: string;
}

/** A text with the cells nothing reads taken off, again until none is left; `keep`'s stay. */
function unreadGone(text: string, keep: ReadonlySet<string>): string {
  let now = text;
  for (let gone = true; gone;) {
    gone = false;
    for (const d of parse(now).cells) {
      if (keep.has(d.name)) continue;
      const ref = new RegExp(`&${d.name}(?![A-Za-z0-9_])`);
      const own = declLine(now, d.name);
      if (!now.split('\n').some((l, i) => i !== own && ref.test(l))) {
        // (a line it can't take off alone, one of a line's several heads: left, and the loop ends)
        const next = deleteCell(now, d.name);
        if (next !== now) {
          now = next;
          gone = true;
        }
      }
    }
  }
  return now;
}

/** A fragment's core up to its signature, heard through a host (see the module's comment). */
export function coreFragment(text: string, options: FragmentCoreOptions = {}): FragmentCore {
  const { standalone = false, ...coreOptions } = options;
  const sig = signatureOf(text);
  if (!sig) return { source: text, why: 'no signature: a collection is cored as a piece' };
  // (its declarations, decision 089, are where it is found, no line it plays: cored without them, written back as they are)
  const declarations = text.split('\n').filter((l) => readFrom(splitComment(l)[0].trim())?.kind === 'signature');
  const bare = withoutDeclarations(text);
  const h = hosted(bare, { kit: null, style: null }, coreOptions, headsOf(bare));
  if (h.why) return { source: text, why: h.why === NO_HEAD ? `${NO_HEAD}: nothing to hear its rewrites by` : h.why };
  const { holes, meterless, source: host } = h;
  const hostNames = [...holes.uses.map((u) => u.replace(/^&/, '')), ...Object.values(HOST)];
  // (what it takes from another fragment, its instrument or a kit's drums, a piece may give in its place: `&bassV`
  // written in a score is the bass's voice, decision 065; kept by name, as the signature's)
  const taken = bare.split('\n').flatMap((l) => {
    const f = readFrom(splitComment(l)[0].trim());
    return f && f.kind === 'use' ? (f.names ?? []) : [];
  });
  const kept = [...sig.names, ...sig.optional, ...(sig.main ? [sig.main] : []), ...taken, ...hostNames.map((n) => `&${n}`)];
  // (a meter the fragment doesn't define is its piece's: a tap read against the host's would be the host's, so it stays)
  let core = toCore(host, { ...coreOptions, interface: kept, ...(meterless || holes.uses.includes('&bar') ? { skip: ['taps'] } : {}) }).source;
  // (the host's lines off again: its stand-ins and its own cells, and what the fold made of them that nothing reads now)
  for (const n of hostNames) if (declLine(core, n) >= 0) core = deleteCell(core, n);
  const interfaceNames = new Set(kept.map((n) => n.replace(/^&/, '')));
  core = unreadGone(core, interfaceNames);
  // (standalone: what it takes stays written in, and the lines nothing reads now off, so only the signature is a from line)
  if (standalone)
    return { source: [...declarations.map((l) => l.trim()), ...core.split('\n').filter((l) => readFrom(splitComment(l)[0].trim()) === undefined)].join('\n').replace(/\n+$/, '') };
  // (what it takes from another fragment back as its `from` line: the cells the core wrote in off, with what only they
  // read, and the line as written, so a piece that gives its own `&bassV` still gives it)
  const fromLines = bare.split('\n').filter((l) => {
    const f = readFrom(splitComment(l)[0].trim());
    return !!f && f.kind !== 'signature';
  });
  // (a fill the from line reads stays: it is the fragment's own, its plugin's to answer, not one a piece gives, #792)
  const fills = new Set(
    parse(text)
      .cells.filter((d) => d.fill)
      .map((d) => d.name),
  );
  for (const n of taken.map((t) => t.replace(/^&/, ''))) if (!fills.has(n) && declLine(core, n) >= 0) core = deleteCell(core, n);
  core = unreadGone(core, new Set([...[...interfaceNames].filter((n) => !taken.includes(`&${n}`)), ...fills]));
  // (the signature lines as written, its declarations each, where Normalise moved or rewrote them, and the from lines after them)
  const lines = core.split('\n').filter((l) => readFrom(splitComment(l)[0].trim()) === undefined);
  return { source: [...declarations.map((l) => l.trim()), ...fromLines.map((l) => l.trim()), ...lines].join('\n').replace(/\n+$/, '') };
}
