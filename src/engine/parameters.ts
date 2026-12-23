/**
 * What a template's parameters stand for (decision 143, #1237): a meter, a level, a mix of notes, one number or a harmony,
 * read from each default's own line (I4), never from its name (I10). The bytecode's header lists them, and a processor
 * written on a voice (`through`, decision 148) is bound by them. Pure.
 */
import type { CellDecl } from './ast';
import { parse } from './parser';
import { signatureOf } from './use';

/** What a signature's parameter stands for, read from its default's own line (decision 143; I4, never its name: I10). */
export type ParameterKind = 'meter' | 'level' | 'notes' | 'harmony' | 'value';

/** A parameter of the piece's signature: a stand-in a host replaces (`&in`, `&bar`), or a panel's knob (`&cutoff`). */
export interface ParameterEntry {
  readonly name: string;
  readonly kind: ParameterKind;
}

/** What a default's line stands for: a meter, a level, a mix of notes, one number, or a harmony (a line of notes or chords). */
function kindOf(d: CellDecl | undefined): ParameterKind {
  if (!d) return 'value';
  const b = d.braid;
  if (b.kind === 'list' && b.perBeat !== undefined) return 'meter';
  if (d.map?.kind === 'amp') return 'level';
  if (b.kind === 'list' && b.tokens.length === 1 && b.tokens[0]!.atom.kind === 'mix') return 'notes';
  if (!d.step && b.kind === 'list' && b.tokens.length === 1 && b.tokens[0]!.atom.kind === 'note') return 'value';
  return 'harmony';
}

/** The signature's parameters, optional then main, each with what its default's line stands for. */
export function parametersOf(text: string): ParameterEntry[] {
  const sig = signatureOf(text);
  if (!sig) return [];
  const decls = new Map(parse(text).cells.map((d) => [d.name, d]));
  const bare = (n: string) => n.replace(/^&/, '');
  return [...sig.optional, ...(sig.main ? [sig.main] : [])].map(bare).map((name) => ({ name, kind: kindOf(decls.get(name)) }));
}
