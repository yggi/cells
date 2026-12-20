/**
 * Live held notes into a piece (decision 128, #1053): the keys a player holds now, written as the line an import of the
 * same notes writes (decision 119), `&held`, a stack in the order struck as semitones from C4, or a rest where none is
 * held. A host writes it at each key struck or let go and loads the text (`createPlayer`'s `load`): the player swaps it
 * in at the next window, its beat kept, and a line that reads `over=&held` (an arpeggiator, `held_arp`) follows the
 * hands. The text stays the one source of truth: what plays is what is written, and Keep writes it as it is.
 * Pure.
 */
/** The most notes a stack holds, as the import's (decision 119 §5): past it, the lowest. */
export declare const MAX_HELD = 16;
/** The name the keys are written under where a host names none: the import's (decision 119). */
export declare const HELD = "held";
/**
 * The `&held` line of the keys held now (MIDI keys, 0–127, in the order struck): `&held [0,4,7]`, each key less 60,
 * or `&held ~` for none. A key struck again while held counts where it was first struck; past `MAX_HELD`, the lowest.
 */
export declare function heldLine(keys: readonly number[], into?: string): string;
/**
 * The `&heldLevel` line of the keys held now (decision 119's, live): the loudest of their velocities (MIDI, 1–127) on
 * the square law MIDI out reads a gain by, `(v/127)²`, to two digits, as the import writes it; `&heldLevel map=amp 0`
 * where none is held. A line multiplied by it plays at the level the keys were struck at.
 */
export declare function heldLevelLine(velocities: readonly number[], into?: string): string;
/** Where `withHeldNotes` writes the keys. */
export interface HeldOptions {
    /**
     * The cell the keys are held into (#1219): `in` writes `&in` and `&inLevel`, so a processor that reads `over=&in`
     * plays over the keys as it plays over a score's harmony written under that name. `held` where left out, the import's.
     */
    readonly into?: string;
}
/**
 * The text with the keys held now as its `&held` line (`heldLine`), or the line of the cell named `into`: the line it
 * writes replaced, an imported one included, or added at its end where it writes none. With their velocities (in the
 * keys' order), its `&heldLevel` line too (`heldLevelLine`), `&<into>Level`. Every other line is as it was, so a load
 * of it moves nothing else (L1).
 */
export declare function withHeldNotes(source: string, keys: readonly number[], velocities?: readonly number[], options?: HeldOptions): string;
