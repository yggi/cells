/**
 * Source edits for the visual editor. The code is the single source of truth:
 * every change made in the graph (turning a cell, switching it off) is a
 * small rewrite of the cell's own line, keeping its comment and the rest of
 * the line as written. Pure string → string, so the code view stays 1:1.
 */
import { spoken } from './spoken';
import { commaSplit, readFrom, throughAt, topTokens } from './parser/use';

/** Split a line into code and its trailing comment (`//`, or `#` at start / after a space; neither inside quotes). */
export function splitComment(line: string): [string, string] {
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') quoted = !quoted;
    else if (!quoted && ((c === '/' && line[i + 1] === '/') || (c === '#' && (i === 0 || /\s/.test(line[i - 1]))))) return [line.slice(0, i), line.slice(i)];
  }
  return [line, ''];
}

/** A line's code at its first `through` (decision 148): what the voice is, and the processors its notes go through ('' for none). */
export function splitThrough(code: string): [string, string] {
  const at = throughAt(code);
  return at < 0 ? [code, ''] : [code.slice(0, at), code.slice(at)];
}

const headOf = (name: string) => new RegExp(`^(\\s*&${name})(?=\\s|$)`);

/** 0-based index of the line declaring &name, or -1. */
export function declLine(source: string, name: string): number {
  const head = headOf(name);
  // (a from line declares none of the text's own: decision 065)
  return source.split('\n').findIndex((l) => head.test(splitComment(l)[0]) && readFrom(splitComment(l)[0].trim()) === undefined);
}

/**
 * 0-based index of the line of a table of sections naming &name as a section (decision 016: `&sections step=&bar &keysBar …`), or
 * -1: a stepped line whose words after its attributes are plain names, &name among them.
 */
function sectionLine(lines: readonly string[], name: string): number {
  return lines.findIndex((l) => {
    const words = splitWords(splitComment(l)[0]);
    if (!/^&\w+$/.test(words[0] ?? '') || !words.some((w) => w.startsWith('step='))) return false;
    const rest = words.slice(1).filter((w) => !isAttrWord(w));
    return rest.length > 0 && rest.every((w) => /^&\w+$/.test(w)) && rest.includes(`&${name}`);
  });
}

/**
 * Rewrite the code part of &name's line; comments and other lines untouched. A section without a line of its own gets
 * one, under its table's (`&keysBar off`); a section's line left with nothing but its name goes again.
 */
/**
 * The line that takes &name from a template as a head (decision 065: `&gypsy from gypsy &key`), and the span its
 * attributes are written in, or null: the head's name to `from`, or, among several heads, to its comma (#684:
 * `&drums, &drumsOut show=mix from …`). A line that takes none of its arguments (`&bd from gm_kit`, maybe a collection,
 * which takes none) has no head of its own.
 */
function copyHead(lines: readonly string[], name: string): { line: number; start: number; end: number } | null {
  for (let i = 0; i < lines.length; i++) {
    const code = splitComment(lines[i]!.replace(/\r$/, ''))[0];
    const form = readFrom(code);
    if (!form || form.kind !== 'use' || !form.names?.includes(`&${name}`)) continue;
    if (form.args === null && form.main === null) return null;
    // (where `from` is: the first word that is it, outside quotes and brackets)
    let at = 0;
    let from = -1;
    for (const w of splitWords(code)) {
      at = code.indexOf(w, at);
      if (w === 'from') {
        from = at;
        break;
      }
      at += w.length;
    }
    if (from < 0) return null;
    // (the left side's top-level commas, outside quotes and brackets: the k-th head's span is between the k-th two)
    const bounds = [0];
    let depth = 0;
    let quoted = false;
    for (let j = 0; j < from; j++) {
      const c = code[j]!;
      if (c === '"') quoted = !quoted;
      else if (!quoted && '([{'.includes(c)) depth++;
      else if (!quoted && ')]}'.includes(c)) depth--;
      else if (c === ',' && !quoted && depth === 0) bounds.push(j + 1);
    }
    bounds.push(from + 1);
    const k = form.names.indexOf(`&${name}`);
    if (bounds.length !== form.names.length + 1) return null;
    return { line: i, start: bounds[k]!, end: bounds[k + 1]! - 1 };
  }
  return null;
}

/** Does a `from` line take &name by name (decision 065)? Then no table of sections declares it. */
const takenFrom = (lines: readonly string[], name: string) =>
  lines.some((l) => {
    const form = readFrom(splitComment(l)[0]);
    return form?.kind === 'use' && form.names?.includes(`&${name}`) === true;
  });

function editDecl(source: string, name: string, f: (code: string, head: RegExp) => string, onCopy = false): string {
  const lines = source.split('\n');
  let i = declLine(source, name);
  if (i < 0 && onCopy) {
    // (a template's copy: its head's attributes go before `from`, the rest of the line as written)
    const copy = copyHead(lines, name);
    if (copy) {
      const cr = lines[copy.line]!.endsWith('\r') ? '\r' : '';
      const line = cr ? lines[copy.line]!.slice(0, -1) : lines[copy.line]!;
      const lead = /^\s*/.exec(line.slice(copy.start))![0];
      const span = line.slice(copy.start + lead.length, copy.end).replace(/\s+$/, '');
      const rest = line.slice(copy.end);
      lines[copy.line] = `${line.slice(0, copy.start)}${lead}${f(span, headOf(name))}${rest.startsWith(',') ? '' : ' '}${rest}${cr}`;
      return lines.join('\n');
    }
  }
  const table = i < 0 && takenFrom(lines, name) ? -1 : sectionLine(lines, name);
  if (i < 0) {
    if (table < 0) return source;
    // (with the table's line ending: a CRLF file stays CRLF)
    lines.splice(table + 1, 0, `&${name}${lines[table].endsWith('\r') ? '\r' : ''}`);
    i = table + 1;
  }
  // (a CRLF file: the line's \r stays at its end, whatever the edit rebuilds)
  const cr = lines[i].endsWith('\r') ? '\r' : '';
  const [whole, comment] = splitComment(cr ? lines[i].slice(0, -1) : lines[i]);
  // (the processors its voice goes through stay as they are, after what is rewritten, decision 148)
  const [code, through] = splitThrough(whole);
  let next = f(code, headOf(name));
  if (through) next = `${next.trimEnd()} ${through}`;
  if (table >= 0 && !comment && next.trim() === `&${name}`) {
    lines.splice(i, 1);
    return lines.join('\n');
  }
  // keep a comment's alignment where possible: pad or trim spaces before it
  if (comment) {
    const before = whole.length;
    const trimmed = next.replace(/\s+$/, '');
    next = trimmed + ' '.repeat(Math.max(1, before - trimmed.length));
  }
  lines[i] = next + comment + cr;
  return lines.join('\n');
}

/** One word of code from `i`, brackets, parentheses and quotes kept whole, and where it ends. */
export function wordAt(code: string, i: number): { text: string; end: number } {
  let depth = 0;
  let quoted = false;
  let j = i;
  for (; j < code.length; j++) {
    const c = code[j]!;
    if (c === '"') quoted = !quoted;
    if (quoted) continue;
    if (c === '[' || c === '(') depth++;
    else if (c === ']' || c === ')') depth = Math.max(0, depth - 1);
    else if (/\s/.test(c) && depth === 0) break;
  }
  return { text: code.slice(i, j), end: j };
}

/** An attribute's value as written: its first word (`70..4800`, `800`, `&lfo`), the cells it is multiplied by, and where it lies. */
export interface AttrValue {
  readonly base: string;
  readonly factors: readonly string[];
  readonly start: number;
  readonly end: number;
}

/**
 * `key=`'s value on a line of code, whole: its first word and every ` * term` after it, as the parser reads a moving
 * parameter (`lpf=70..4800 * &eg * &lfo`: sound.md, *Parameters as cells*); null where it isn't written (#470). A
 * frontend that sets a moving parameter's range and keeps its cells writes `[base, ...factors].join(' * ')` back.
 */
export function attrValue(code: string, key: string): AttrValue | null {
  const m = new RegExp(`(^|\\s)${key}=`).exec(code);
  if (!m) return null;
  const start = m.index + m[0].length;
  const first = wordAt(code, start);
  const factors: string[] = [];
  let end = first.end;
  for (;;) {
    const times = /^\s*\*\s*/.exec(code.slice(end));
    if (!times) break;
    const term = wordAt(code, end + times[0].length);
    if (!term.text) break;
    factors.push(term.text);
    end = term.end;
  }
  return { base: first.text, factors, start, end };
}

/**
 * Set (or with null, remove) a `key=value` attribute on &name. New attributes go right after the name; on a template's copy,
 * its head's, before `from` (`&gypsy show=braid from gypsy &key`).
 */
export function setAttr(source: string, name: string, key: string, value: string | null): string {
  return editDecl(
    source,
    name,
    (code, head) => {
      // (its value whole: a word, brackets, parentheses and quotes kept, and a moving parameter's ` * term`s: #470)
      const v = attrValue(code, key);
      if (!v) return value === null ? code : code.replace(head, `$1 ${key}=${value}`);
      if (value !== null) return code.slice(0, v.start) + value + code.slice(v.end);
      const at = v.start - key.length - 1;
      const from = /\s/.test(code[at - 1] ?? '') ? at - 1 : at;
      return code.slice(0, from) + code.slice(v.end);
    },
    true,
  );
}

/** Respell a `key=` on &name as `to=`, its value and place kept (an alias as ours: cutoff=800 → lpf=800); on a template's copy, its head's. */
export function renameAttr(source: string, name: string, from: string, to: string): string {
  return editDecl(source, name, (code) => code.replace(new RegExp(`(\\s)${from}=`), `$1${to}=`), true);
}

/**
 * Add or remove a bare flag (`off`) on &name; on a template's copy, its head's, before `from` (#686: `&bar off from bar &tempo`).
 * A new one goes right after the name, or after the flag `after` where the line has it.
 */
function setFlag(source: string, name: string, flag: string, on: boolean, after?: string): string {
  return editDecl(
    source,
    name,
    (code, head) => {
      const re = new RegExp(`\\s${flag}(?=\\s|$)`);
      if (re.test(code)) return on ? code : code.replace(re, '');
      if (!on) return code;
      const beside = new RegExp(`(\\s${after})(?=\\s|$)`);
      return code.replace(after && beside.test(code) ? beside : head, `$1 ${flag}`);
    },
    true,
  );
}

/** The circle of fifths' notes, its n-th first (fifths(n), fifths(G)). */
const FIFTHS = ['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#', 'Ab', 'Eb', 'Bb', 'F'];

/**
 * shift=n on &name (0 removes it). A circle of fifths turned by its own argument (`fifths(1)`, `fifths(G)`, no `shift=`)
 * is turned there: by name if it was written by name, `fifths()` at 0.
 */
export function setShift(source: string, name: string, shift: number): string {
  // (a section is one step, stepped as its table is: a turn changes nothing, so none is written; one already written can go)
  const lines = source.split('\n');
  const own = declLine(source, name);
  if (sectionLine(lines, name) >= 0 && (own < 0 || (splitWords(splitComment(lines[own])[0]).slice(1).every(isAttrWord) && !/\sshift=/.test(lines[own])))) return source;
  let circle = false;
  const turned = editDecl(source, name, (code) => {
    const m = /\bfifths\(([^)]*)\)/.exec(code);
    if (!m || /\sshift=/.test(code)) return code;
    circle = true;
    // (an argument with parentheses of its own, fifths(free(G)): not a turn written here, so not one to rewrite)
    if (m[1].includes('(')) return code;
    const byName = /^\s*[A-G]/.test(m[1]);
    const arg = shift === 0 && !byName ? '' : byName ? FIFTHS[((shift % 12) + 12) % 12] : String(shift);
    return code.replace(m[0], `fifths(${arg})`);
  });
  return circle ? turned : setAttr(source, name, 'shift', shift === 0 ? null : String(shift));
}

/** `off` on &name. */
export const setOff = (source: string, name: string, off: boolean) => setFlag(source, name, 'off', off);

/**
 * Why `setOff` can't switch &name off or on, or null where it can (#686): a collection's cell has no line of its own to
 * carry it until `takeIn` writes one. A template's head, alone on its line or among several, carries it after its name
 * (#684: `&drums, &drumsOut off from …`). A frontend asks before it toggles, so a toggle that can't is said, not silently dropped.
 */
export function offProblem(source: string, name: string): string | null {
  if (setOff(source, name, true) !== source || setOff(source, name, false) !== source) return null;
  for (const raw of source.split('\n')) {
    const form = readFrom(splitComment(raw)[0]);
    if (form?.kind !== 'use' || !(form.names?.includes(`&${name}`) ?? true)) continue;
    return spoken(`&${name} is ${form.id}'s cell, given by a from line: take it in first (its own line) and switch that off`);
  }
  return spoken(`&${name} is no cell of this piece's to switch off`);
}

// ------------------------------------------------------------------ whole-line edits

/** Split code into words at whitespace outside brackets, parentheses, alternations and quotes (`[0, 4, 7]`, `<0 2>`, `label="a b"` stay one word). */
export function splitWords(code: string): string[] {
  const out: string[] = [];
  let depth = 0;
  // (<…>: counted only outside brackets, where &x[<<] has its own)
  let angle = 0;
  let quoted = false;
  let cur = '';
  for (const ch of code) {
    // a quoted text (a label) is one word, spaces and brackets and all
    if (ch === '"') quoted = !quoted;
    if (!quoted && (ch === '[' || ch === '(')) depth++;
    if (!quoted && (ch === ']' || ch === ')')) depth = Math.max(0, depth - 1);
    if (!quoted && depth === 0 && ch === '<') angle++;
    if (!quoted && depth === 0 && ch === '>') angle = Math.max(0, angle - 1);
    if (/\s/.test(ch) && depth === 0 && angle === 0 && !quoted) {
      if (cur) out.push(cur);
      cur = '';
    } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

const isAttrWord = (w: string) => /^[a-z][a-zA-Z]*=/.test(w) || w === 'off';

/**
 * Words with a moving parameter's ` * term`s joined to the attribute they multiply (`lpf=70..4800`, `*`, `&eg` →
 * `lpf=70..4800 * &eg`), as the parser reads them: an attribute's value, not words of the braid (#470).
 */
function withFactors(words: readonly string[]): string[] {
  const out: string[] = [];
  for (let k = 0; k < words.length; k++) {
    const w = words[k]!;
    const last = out[out.length - 1];
    const open = last !== undefined && isAttrWord(last) && last.includes('=');
    if (open && (w === '*' || w.startsWith('*') || last.endsWith('*'))) {
      const joined = w === '*' && k + 1 < words.length ? `${w} ${words[++k]!}` : w;
      out[out.length - 1] = `${last} ${joined}`;
    } else out.push(w);
  }
  return out;
}

/** Does &name's declaration continue onto further lines (a mix written over several)? */
export function spansLines(source: string, name: string): boolean {
  const i = declLine(source, name);
  return i >= 0 && /[+*,[]\s*$/.test(splitComment(source.split('\n')[i])[0]);
}

/** The words of &name's declaration: head (`&name`), attributes (`key=value`, `off`), braid. */
export function declWords(source: string, name: string): { head: string[]; attrs: string[]; braid: string[] } | null {
  const i = declLine(source, name);
  if (i < 0) return null;
  const words = withFactors(splitWords(splitThrough(splitComment(source.split('\n')[i])[0])[0]));
  const head = words.slice(0, 1);
  const rest = words.slice(head.length);
  return { head, attrs: rest.filter(isAttrWord), braid: rest.filter((w) => !isAttrWord(w)) };
}

/**
 * The attributes of &name as written: key → value text (`off` → ''). On a template's copy, its head's, written before
 * `from` (`&bar swing=8n:2/3 from bar &tempo`): the read side of what `setAttr`, `setOff` and `setFlag` write (#1019).
 */
export function attrsOf(source: string, name: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const a of declWords(source, name)?.attrs ?? headAttrs(source, name)) {
    const eq = a.indexOf('=');
    if (eq < 0) out.set(a, '');
    else out.set(a.slice(0, eq), a.slice(eq + 1));
  }
  return out;
}

/** A template copy's head's attributes (`copyHead`'s span, after its `&name`); none where &name is no copy's head. */
function headAttrs(source: string, name: string): string[] {
  const lines = source.split('\n');
  const copy = copyHead(lines, name);
  if (!copy) return [];
  const span = lines[copy.line]!.replace(/\r$/, '').slice(copy.start, copy.end);
  return withFactors(splitWords(span)).slice(1).filter(isAttrWord);
}

/**
 * Replace &name's braid with these tokens (attributes and comment stay). An empty list leaves it blank. A braid left
 * free stays free: `free(0 2 4)` becomes `free(<tokens>)`, its default rewritten.
 */
export function setBraid(source: string, name: string, braid: readonly string[]): string {
  const w = declWords(source, name);
  if (!w || spansLines(source, name)) return source;
  const free = w.braid.length === 1 && /^free\(\s*[^"\s]/.test(w.braid[0]) && braid.length > 0;
  return editDecl(source, name, (code) => {
    const indent = /^\s*/.exec(code)![0];
    return indent + [...w.head, ...w.attrs, ...(free ? [`free(${braid.join(' ')})`] : braid)].join(' ');
  });
}

/**
 * How &name reads its values (#1027's (a)): null, its steps are events (notes, in a product with a voice); `hold`, a held
 * signal; `ramp`, a ramped one, coming round to the lap's first step; `ramp edge`, a ramp that holds its last (#1180). One
 * slot of four, so setting one clears the others (and a `map=lin` with them).
 * Its clock is `setTiming`'s: `loop=` no longer holds by itself.
 */
export function setReading(source: string, name: string, reading: 'hold' | 'ramp' | 'ramp edge' | null): string {
  const out = attrsOf(source, name).get('map') === 'lin' ? setAttr(source, name, 'map', null) : source;
  const ramped = setFlag(setFlag(out, name, 'hold', reading === 'hold'), name, 'ramp', reading === 'ramp' || reading === 'ramp edge');
  return setFlag(ramped, name, 'edge', reading === 'ramp edge', 'ramp');
}

/** step= and loop= are one setting written two ways: setting one clears the other. */
export function setTiming(source: string, name: string, key: 'step' | 'loop', value: string | null): string {
  const other = key === 'step' ? 'loop' : 'step';
  return setAttr(setAttr(source, name, other, null), name, key, value);
}

/** Remove &name's declaration (with any continuation lines). */
export function deleteCell(source: string, name: string): string {
  const lines = source.split('\n');
  const i = declLine(source, name);
  if (i < 0) return source;
  let end = i;
  while (end + 1 < lines.length && /[+*,[]\s*$/.test(splitComment(lines[end])[0])) end++;
  lines.splice(i, end - i + 1);
  return lines.join('\n');
}

/** Cells that mention &name somewhere in their declaration (they'd break if it went). */
export function usersOf(source: string, name: string): string[] {
  const re = new RegExp(`&${name}(?![A-Za-z0-9_])`);
  const users: string[] = [];
  for (const line of source.split('\n')) {
    const code = splitComment(line)[0];
    const head = /^\s*&([A-Za-z_][A-Za-z0-9_]*)/.exec(code);
    if (!head || head[1] === name || readFrom(code) !== undefined) continue;
    if (re.test(code.slice(head[0].length))) users.push(head[1]);
  }
  return users;
}

/** A fresh name: cell1, cell2, … (the first not taken). */
export function freshName(source: string, stem = 'cell'): string {
  for (let k = 1; ; k++) if (declLine(source, `${stem}${k}`) < 0) return `${stem}${k}`;
}

/** Append a new, blank cell — the chromatic default — and return its name. */
export function addCell(source: string): { source: string; name: string } {
  const name = freshName(source);
  const body = source.replace(/\s*$/, '');
  return { source: `${body}\n&${name}\n`, name };
}

/** A valid, free name for a cell? Returns why not, or null if fine. */
export function nameProblem(source: string, name: string, current?: string): string | null {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) return 'Letters, digits and _ only, starting with a letter';
  if (name !== current && declLine(source, name) >= 0) return `&${name} already exists`;
  return null;
}

/** Rename &from to &to: its declaration and every reference to it (comments are left as written). */
export function renameCell(source: string, from: string, to: string): string {
  if (from === to || nameProblem(source, to, from)) return source;
  const re = new RegExp(`&${from}(?![A-Za-z0-9_])`, 'g');
  return source
    .split('\n')
    .map((line) => {
      const [code, comment] = splitComment(line);
      return code.replace(re, `&${to}`) + comment;
    })
    .join('\n');
}

/**
 * Split a token in two: `x@n` shares its length between two (`x@2` → `x x`),
 * anything else is doubled (`x` → `x x`, one step longer).
 */
export function splitToken(token: string): [string, string] {
  const m = /^(.*)@(\d+)$/.exec(token);
  if (m && +m[2] > 1) {
    const n = +m[2];
    const a = Math.floor(n / 2);
    const b = n - a;
    const w = (k: number) => (k === 1 ? m[1] : `${m[1]}@${k}`);
    return [w(a), w(b)];
  }
  return [token, token];
}

/** Replace the text at a span (1-based line and column) of the source. */
export function replaceSpan(source: string, span: { line: number; col: number; len: number }, text: string): string {
  const lines = source.split('\n');
  const l = lines[span.line - 1];
  if (l === undefined) return source;
  lines[span.line - 1] = l.slice(0, span.col - 1) + text + l.slice(span.col - 1 + span.len);
  return lines.join('\n');
}

/** A free(…) with a new value, written back where it stands (a marking becomes explicit). */
export function setFree(
  source: string,
  spec: {
    value: number;
    unit: string;
    lo: number;
    hi: number;
    span: { line: number; col: number; len: number };
    labels?: readonly string[];
    label?: string;
    text?: string;
    byName?: true;
    braid?: string;
  },
  value: number | string,
): string {
  // a braid: free(0 4 7 ~), its steps as given (a take, or a default rewritten)
  if (spec.braid !== undefined) return replaceSpan(source, spec.span, `free(${String(value).replace(/[()]/g, '').trim() || spec.braid})`);
  // (its own name, last, kept as the value moves: decision 147)
  const label = spec.label === undefined ? '' : `, label="${spec.label}"`;
  // a text: free("…") (quotes can't be inside: they're dropped)
  if (typeof value === 'string') return replaceSpan(source, spec.span, `free("${value.replace(/"/g, '')}"${label})`);
  const v = Math.min(spec.hi, Math.max(spec.lo, value));
  // (a pitch class written by name stays one: free(D) → free(E))
  if (spec.byName) {
    const names = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
    const own = spec.labels && spec.labels.join(' ') !== names.join(' ') ? `, "${spec.labels.join(' ')}"` : '';
    return replaceSpan(source, spec.span, `free(${names[Math.round(v) % 12]}${own}${label})`);
  }
  const range = spec.hi - spec.lo;
  const digits = spec.labels ? 0 : range >= 20 ? 0 : range >= 2 ? 1 : 2;
  const named = spec.labels ? `, "${spec.labels.join(' ')}"` : '';
  const text = `free(${+v.toFixed(digits)}${spec.unit}, ${spec.lo}..${spec.hi}${named}${label})`;
  return replaceSpan(source, spec.span, text);
}

/** A `from` line taking `id` with arguments given (`name=value`, as written): each replaced where the line gives it, else added. */
export function withFromArgs(line: string, id: string, args: readonly (readonly [string, string])[]): string {
  return withArgsAfter(line, new RegExp(`\\bfrom\\s+("?)${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\1`).exec(line), args);
}

/** A line whose `n`th processor (`through arpeggiator`, from 0, decision 148) is given arguments, as `withFromArgs` gives a from line's. */
export function withThroughArgs(line: string, n: number, args: readonly (readonly [string, string])[]): string {
  const at = throughAt(splitComment(line)[0]);
  if (at < 0) return line;
  // (each word through outside the parentheses starts one)
  const starts = topTokens(line.slice(at)).filter((t) => t.text === 'through');
  const start = starts[n];
  if (!start) return line;
  const m = /^through\s+(?:"[^"]*"|[A-Za-z_][A-Za-z0-9_]*)/.exec(line.slice(at + start.at));
  if (!m) return line;
  return withArgsAfter(line, { index: at + start.at, 0: m[0] }, args);
}

/** A line whose id, matched at `m`, is given arguments: each replaced where its parentheses give it, else added. */
function withArgsAfter(line: string, m: { readonly index: number; readonly 0: string } | null, args: readonly (readonly [string, string])[]): string {
  if (!m) return line;
  const end = m.index + m[0].length;
  const list = /^\s*\(/.test(line.slice(end)) ? topTokens(line.slice(end))[0]! : null;
  let inner = list ? commaSplit(list.text.slice(1, -1)).filter(Boolean) : [];
  for (const [name, value] of args) {
    const i = inner.findIndex((a) => a.split('=')[0]!.trim() === name);
    if (i >= 0) inner[i] = `${name}=${value}`;
    else inner = [...inner, `${name}=${value}`];
  }
  return `${line.slice(0, end)}(${inner.join(', ')})${line.slice(list ? end + list.at + list.text.length : end)}`;
}
