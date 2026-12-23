/**
 * The `from` line's forms (decision 065): read by the parser, the expansion (`../use.ts`) and a piece file's lockfile.
 * A `use` line (decisions 054, 059) is retired: Migrate stopped reading it (#588), and the parser says so.
 */

const NAME = '&[A-Za-z_][A-Za-z0-9_]*';

/** An id as written: a word as it is, the double quotes taken off. */
const idOf = (written: string) => (written.startsWith('"') ? written.slice(1, -1) : written);

/** An id that can be written bare: a word. */
export const isWordId = (id: string): boolean => /^[A-Za-z_][A-Za-z0-9_]*$/.test(id);

/** Does the line start with `use`, the retired form? */
export const isUse = (code: string): boolean => /^\s*use(?![A-Za-z0-9_])/.test(code);

/**
 * A `from` line (decision 065): `&key from harmonic_minor D`, `&bar from swung_4_4(swing=8n:.64) &tempo`, `&bd, &sd from
 * gm_kit`, `* from gm_kit`; or, with no id, a fragment's signature: `&bar from (&swing) &tempo`.
 */
export type FromForm =
  | {
      readonly kind: 'use';
      /** The fragment's id: a word as written (`gm_kit`), or what the double quotes hold (`"my riff"`). */
      readonly id: string;
      /** The names the line binds (`&key`, `&kick` of `&kick=bd`), each once; null for `*`. */
      readonly names: readonly string[] | null;
      /**
       * What each of `names` takes from the fragment, in the same order (`&bd` of `&kick=bd`; the name itself where the line
       * writes no `=`, decision 075 §3a); null for `*`. The fragment's name is a word of the line, as a keyword is.
       */
      readonly takes: readonly string[] | null;
      /**
       * The attributes written before `from` (`label="my key"`), each a `key=value` as written, or the flag `off` (#686):
       * the head's, where the line takes one; where it takes several, the last one's (`&drums, &drumsOut show=mix from …`).
       */
      readonly head: readonly string[];
      /**
       * Each name's attributes, in the order of `names`, written after it and before its comma or `from` (#684, decision
       * 065 §4): `&drums label="kit", &drumsOut show=mix from …`. Only where the line takes several names and some carry
       * attributes; the last one's are `head`.
       */
      readonly each?: readonly (readonly string[])[];
      /** The named arguments, in parentheses (`swing=8n:.64`), as written; null where there are none. */
      readonly args: readonly { readonly name: string; readonly value: string }[] | null;
      /** The rest of the line, the main argument as written (a cell's body), or null where there is none. */
      readonly main: string | null;
      /** The processors its voice's notes go through, in order (`through arpeggiator`, decision 148); absent for none. */
      readonly through?: readonly ThroughForm[];
    }
  | {
      readonly kind: 'signature';
      /** The heads (`&bar`). */
      readonly names: readonly string[];
      /** The optional parameters (`&swing`), in the order written. */
      readonly optional: readonly string[];
      /** The main parameter (`&tempo`), or null where there is none. */
      readonly main: string | null;
      /** Its declaration's attributes after it, as written (`style=(&funk | &techno)`, `facet=mode`, `mode=dorian`; decision 089): the repository reads them, the compile none. */
      readonly attributes?: readonly string[];
    }
  | {
      /** A collection's declaration, `* from` with no id (decision 089): its attributes, as written; it compiles to nothing. */
      readonly kind: 'declaration';
      readonly attributes: readonly string[];
    };

/** A line's top-level tokens: split at spaces outside quotes and brackets, each with where it starts. */
export function topTokens(text: string): { readonly text: string; readonly at: number }[] {
  const out: { text: string; at: number }[] = [];
  let depth = 0;
  let quoted = false;
  let start = -1;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i];
    if (c === undefined || (!quoted && depth === 0 && /\s/.test(c))) {
      if (start >= 0) out.push({ text: text.slice(start, i), at: start });
      start = -1;
      continue;
    }
    if (start < 0) start = i;
    if (c === '"') quoted = !quoted;
    else if (!quoted && '([{'.includes(c)) depth++;
    else if (!quoted && ')]}'.includes(c)) depth = Math.max(0, depth - 1);
  }
  return out;
}

/** A list in parentheses, split at its top-level commas, each trimmed; null where it isn't one. */
function listIn(text: string): string[] | null {
  if (!text.startsWith('(') || !text.endsWith(')')) return null;
  const out = commaSplit(text.slice(1, -1));
  return out.length === 1 && out[0] === '' ? [] : out;
}

/** A text split at its top-level commas (outside quotes and brackets), each part trimmed. */
export function commaSplit(inner: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quoted = false;
  let start = 0;
  for (let i = 0; i <= inner.length; i++) {
    const c = inner[i];
    if (c === undefined || (c === ',' && !quoted && depth === 0)) {
      out.push(inner.slice(start, i).trim());
      start = i + 1;
      continue;
    }
    if (c === '"') quoted = !quoted;
    else if (!quoted && '([{'.includes(c)) depth++;
    else if (!quoted && ')]}'.includes(c)) depth--;
  }
  return out;
}

/** A name on a `from` line's left side: `&key`, or `&kick=bd`, the piece's name for the fragment's `bd`. */
const TAKEN = `${NAME}(?:=[A-Za-z_][A-Za-z0-9_]*)?`;
const TAKEN_ALONE = new RegExp(`^${TAKEN}$`);
/** A `from` line's start: `*`, or a name followed by a space, a comma or the line's end. */
const LEFT = new RegExp(`^\\s*(\\*|${TAKEN})(?=[\\s,]|$)`);
const NAME_ALONE = new RegExp(`^${NAME}$`);
const WORD_ID = /^[A-Za-z_][A-Za-z0-9_]*/;
const QUOTED_ID = /^"[^"]*[^"\s][^"]*"/;
/** A token that is an attribute, `key=value`. */
export const isAttribute = (token: string): boolean => /^[A-Za-z_][A-Za-z0-9_]*=/.test(token);

/**
 * Whether tokens are a declaration's attributes alone (decision 089): each `name=value`, and a style's weight after it
 * (`style=&funk * .5`, the `*` and the number apart).
 */
function declarationOnly(tokens: readonly string[]): boolean {
  for (let i = 0; i < tokens.length; i++) {
    if (!isAttribute(tokens[i]!)) return false;
    if (tokens[i]!.startsWith('style=') && tokens[i + 1] === '*' && /^-?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)$/.test(tokens[i + 2] ?? '')) i += 2;
  }
  return true;
}

/** The flags a head may carry before `from`, as a cell's line does: `off` (#686: `&bar off from bar &tempo`). */
export const HEAD_FLAGS: ReadonlySet<string> = new Set(['off']);

/** A processor a voice's notes go through (decision 148): its id, and the cells of it the line sets, by keyword. */
export interface ThroughForm {
  readonly id: string;
  readonly args: readonly { readonly name: string; readonly value: string }[] | null;
}

/** An id and its named arguments at the start of a text, with how long they are; null where it doesn't start so. */
function idWithArgs(rest: string): (ThroughForm & { readonly len: number }) | null {
  const idText = (QUOTED_ID.exec(rest) ?? WORD_ID.exec(rest))?.[0];
  if (!idText) return null;
  const tail = rest.slice(idText.length);
  if (!/^\s*\(/.test(tail)) return tail && !/^\s/.test(tail) ? null : { id: idOf(idText), args: null, len: idText.length };
  const list = topTokens(tail.trimStart())[0]!.text;
  const parts = listIn(list);
  if (!parts) return null;
  const args: { name: string; value: string }[] = [];
  for (const p of parts) {
    // (a cell of the copy's by its name, or one attribute of it, `arp.legato=.3`, decision 148)
    const m = /^([A-Za-z_][A-Za-z0-9_]*(?:\.[a-z][a-z0-9]*)?)\s*=\s*(\S[\s\S]*)$/.exec(p);
    if (!m || args.some((a) => a.name === m[1])) return null;
    args.push({ name: m[1]!, value: m[2]!.trim() });
  }
  return { id: idOf(idText), args, len: idText.length + (tail.length - tail.trimStart().length) + list.length };
}

/** Where a line's `through` starts (its first top-level one, after the line's name), or −1. */
export function throughAt(code: string): number {
  if (!/\sthrough(?:\s|$)/.test(code)) return -1;
  return topTokens(code).find((t, i) => i > 0 && t.text === 'through')?.at ?? -1;
}

/** The processors after a line's `through`, each written with its own (`through a through b(x=1)`), read; null where they are malformed. */
export function readThrough(clause: string): readonly ThroughForm[] | null {
  const out: ThroughForm[] = [];
  let rest = clause.trim();
  while (rest) {
    const word = /^through\s+/.exec(rest);
    const one = word && idWithArgs(rest.slice(word[0].length));
    if (!one) return null;
    out.push({ id: one.id, args: one.args });
    rest = rest.slice(word[0].length + one.len).trim();
  }
  return out.length ? out : null;
}

/** What a malformed `through` is told. */
export const THROUGH_FORM =
  'through names the processor a voice’s notes go through, one after each: &lead loop=C4 from synth through chords through arpeggiator, a cell of the processor’s, or one attribute of it, set in parentheses (through arpeggiator(arp.legato=.3))';

/** Processors written as a line writes them: ` through chords through "my arp"(rate=2)`. */
export const throughText = (through: readonly ThroughForm[] = []): string =>
  through.map((t) => ` through ${isWordId(t.id) ? t.id : `"${t.id}"`}${t.args?.length ? `(${t.args.map((a) => `${a.name}=${a.value}`).join(', ')})` : ''}`).join('');

/**
 * A `from` line (decision 065), read: a use of a fragment or a signature; null where the line has a top-level `from`
 * after its names and isn't one; undefined where it isn't a `from` line at all (a cell, a `from` line).
 */
export function readFrom(code: string): FromForm | null | undefined {
  // (what its voice goes through, decision 148: after everything else the line says)
  const at = throughAt(code);
  if (at >= 0) {
    const form = readFrom(code.slice(0, at));
    if (!form) return form;
    const through = readThrough(code.slice(at));
    return through && form.kind === 'use' ? { ...form, through } : null;
  }
  const left = LEFT.exec(code);
  if (!left) return undefined;
  const tokens = topTokens(code);
  const leftEnd = left[0].length;
  const from = tokens.findIndex((t) => t.at >= leftEnd && t.text === 'from');
  if (from < 0) return undefined;
  const all = left[1] === '*';
  // (the left side, each name with the attributes written after it, to its comma or `from`: #684)
  const segments = all ? null : commaSplit(code.slice(0, tokens[from]!.at)).map((part) => topTokens(part).map((t) => t.text));
  if (segments && segments.some((seg) => !seg.length || !TAKEN_ALONE.test(seg[0]!))) return null;
  const pairs = segments ? segments.map((seg) => seg[0]!.split('=') as [string, string?]) : null;
  const taken = pairs?.map(([n, t]) => [n, t === undefined ? n : `&${t}`] as const) ?? null;
  // (a line that renames binds each name once and takes each of the fragment's once: `&a=bd, &a=sd` is two meanings)
  const once = (xs: readonly string[]) => new Set(xs).size === xs.length;
  if (taken && pairs!.some(([, t]) => t !== undefined) && !(once(taken.map(([n]) => n)) && once(taken.map(([, t]) => t)))) return null;
  const unique = taken ? [...new Map(taken)] : null;
  const names = unique ? unique.map(([n]) => n) : null;
  const takes = unique ? unique.map(([, t]) => t) : null;
  const attrs = segments ? segments.map((seg) => seg.slice(1)) : [tokens.filter((t, i) => t.at >= leftEnd && i < from).map((t) => t.text)];
  if (attrs.flat().some((t) => !isAttribute(t) && !HEAD_FLAGS.has(t)) || (all && attrs[0]!.length)) return null;
  // (a name taken twice is taken once: its attributes are its first writing's, and two writings of one name with
  // attributes are two meanings)
  if (taken && unique && unique.length < taken.length && attrs.some((a) => a.length)) return null;
  const head = attrs.at(-1)!;
  const each = attrs.length > 1 && attrs.some((a) => a.length) ? attrs : null;
  const rest = code.slice(tokens[from]!.at + 4).trim();
  const restTokens = topTokens(rest).map((t) => t.text);
  // (a collection's declaration: `* from` with no id, its attributes alone, decision 089)
  if (all && !head.length && declarationOnly(restTokens)) return { kind: 'declaration', attributes: restTokens };
  // (a signature: nothing, a list of parameters or a name after `from`, no id; then its declaration's attributes)
  if (rest === '' || rest.startsWith('(') || rest.startsWith('&') || declarationOnly(restTokens)) {
    if (!names || head.length || each || takes!.some((t, i) => t !== names[i])) return null;
    const after = restTokens;
    const optional = after[0]?.startsWith('(') ? listIn(after[0]) : [];
    if (optional === null || optional.some((p) => !NAME_ALONE.test(p))) return null;
    const tail = after.slice(after[0]?.startsWith('(') ? 1 : 0);
    const main = tail[0] !== undefined && !isAttribute(tail[0]) ? tail[0] : null;
    if (main !== null && !NAME_ALONE.test(main)) return null;
    const attributes = tail.slice(main === null ? 0 : 1);
    if (!declarationOnly(attributes)) return null;
    return { kind: 'signature', names, optional: [...new Set(optional)], main, ...(attributes.length ? { attributes } : {}) };
  }
  const taking = idWithArgs(rest);
  if (!taking) return null;
  const { id, args } = taking;
  const tail = rest.slice(taking.len);
  const main = tail.trim();
  return { kind: 'use', id, names, takes, head, ...(each ? { each } : {}), args, main: main || null };
}

/** A `from` line's left side, written: `&kick=bd, &sd`, or `*` for every name. */
export const leftOf = (names: readonly string[] | null, takes: readonly string[] | null = names, each?: readonly (readonly string[])[]): string =>
  names ? names.map((n, i) => [takes && takes[i] !== n ? `${n}=${takes[i]!.slice(1)}` : n, ...(i < names.length - 1 ? (each?.[i] ?? []) : [])].join(' ')).join(', ') : '*';

/** What a malformed `from` line is told. */
export const FROM_FORM =
  'A from line says where its cells come from: &key from harmonic_minor D, &bar from swung_4_4(swing=8n:.64) &tempo, &bd, &sd from gm_kit, &kick=bd from gm_kit (the piece’s &kick, the kit’s bd), * from gm_kit; the head’s attributes go before from (&key label="…" from …), each head’s after its name where a line takes several (&drums, &drumsOut show=mix from …), the named arguments in parentheses; with no id, a fragment’s signature: &bar from (&swing) &tempo';

/**
 * What a `use` line is told (decision 065, #588): it is retired, and the line says where its cells come from. It names no
 * `from` line of its own, since only the fragment says whether that is a collection's (`&bd, &sd from gm_kit`) or a
 * template's, with its arguments (`&key from diatonic D`): #406.
 */
export const USE_RETIRED =
  'use is retired (decision 065): a line says where its cells come from, &bd, &sd from gm_kit (a collection, by name) or &key from diatonic(mode=dorian) D (a template, with its arguments)';
