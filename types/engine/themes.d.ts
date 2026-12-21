/**
 * `progression` (#1217, decision 144): the harmony facet's default generator, a built-in plugin-fragment whose one fill is
 * a braid (decision 085, 090), eight bars of `&harm` written from a style's harmony and entropy, a mode, the kind of
 * section and a seed. It is what plays where no harmony fragment lies near the style: a frontend takes it by its name
 * on a miss, and plays no table of its own.
 *
 * Lifted from yggi/jambot packages/engine/src/themes.ts @ 7ad2f5d (`buildTheme`, its `TRANSITIONS`, `CADENCE` and
 * `VAMPS`, the prototype's tables and #516's for phrygian, lydian and locrian), draw for draw: the same arguments write
 * the slots Jambot's theme lays, as a lap of stacks of the key's degrees (`fixtures/jambot-themes.txt`).
 *
 * - **Under `harm` .33** a vamp: one of the mode's vamps (`VAMPS`, which `tonic_vamp` and its siblings were lifted from),
 *   drawn; under .15 its first chord four bars and its second four, from .15 two bars each, twice over. A contrast
 *   (`kind` b or build) moves off the vamp `avoid` names, its A theme's.
 * - **From .33** a progression of four bars walked through the mode's transition table (flattened by `entropy`), more
 *   motion by fifths as `harm` rises past .4, the fourth bar a cadence to the mode's dominant (`CADENCE`), and past .7 a
 *   bar's secondary dominant on its second half, or a ii–V for the fourth; the second four bars repeat the first, the
 *   last of them drawn again with a chance that grows with entropy.
 * - **The draws** are Jambot's: mulberry32 keyed by `seed`, the stream Jambot's themes draw from, `section` and the
 *   draw's count, so a section's lap is the one Jambot's band laid there.
 *
 * Pure: the same arguments answer the same text. Its work is a draw each, its fuel 64.
 */
import type { PluginFragment } from './fills';
export declare const PROGRESSION: PluginFragment;
