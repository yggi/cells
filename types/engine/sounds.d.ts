/**
 * Recordings a piece plays (decision 115, #1054): cells holds no samples of its own and its built-in voices use none, but a
 * voice may play a recording the host hands in, `s=sound(ref)`. The text names it; the bytes are the host's: its sound
 * store, a sound fragment beside the piece, a URI, or, as a last resort and for core, a fenced block in the piece file
 * itself (```` ```sound sha256:… name.wav ````, base64, at most `INLINE_LIMIT` bytes a file). Pure: the host computes a
 * hash, core compares them as text.
 */
/** A recording as the renderer reads it: one channel (mono) or two (stereo), at its own rate. */
export interface Sound {
    readonly rate: number;
    readonly channels: readonly Float32Array[];
}
/** How a sound is named: by its bytes' hash, by a unique name (a sound fragment's), or by where the host fetches it. */
export type SoundRef = {
    readonly kind: 'hash';
    readonly ref: string;
} | {
    readonly kind: 'name';
    readonly ref: string;
} | {
    readonly kind: 'uri';
    readonly ref: string;
};
/** What is inside `sound(…)`: a hash, a name or a URI; null for anything else. */
export declare function readSoundRef(text: string): SoundRef | null;
/** The reference an `s=` value names, `sound(sha256:…)` → `sha256:…`; null where it names a built-in wave. */
export declare function soundOf(s: unknown): string | null;
/**
 * The live input an `s=` value names (decision 118), `input(EP-133)` → `EP-133`; null where it names anything else. A name
 * as a recording's is (a letter or `_`, then letters, digits, `_`, `.` and `-`): the host's for one of its inputs.
 */
export declare function inputOf(s: unknown): string | null;
/** At most this many bytes of inline sound in one file (the owner, 2026-12-06: 1 MB); beyond it, a reference. */
export declare const INLINE_LIMIT = 1000000;
/** A recording written inline: the reference it answers (its hash), a name to save it under, and its bytes (a WAV file). */
export interface InlineSound {
    readonly ref: string;
    readonly name: string | null;
    readonly bytes: Uint8Array;
    /** Its fence's first line, 1-based. */
    readonly line: number;
}
/**
 * The ```` ```sound sha256:… name.wav ```` fences of a piece file, each a base64 WAV: what they hold, and what is wrong with
 * any (a reference that isn't a hash, base64 that isn't, the file over `INLINE_LIMIT`). The hash is the host's to check.
 */
export declare function inlineSounds(text: string): {
    readonly sounds: readonly InlineSound[];
    readonly problems: readonly {
        readonly line: number;
        readonly message: string;
    }[];
};
/** A fence for a recording, its bytes base64 in lines of 76. */
export declare function inlineSoundFence(ref: string, bytes: Uint8Array, name?: string): string;
/** Base64 to bytes (RFC 4648, padded or not); null where it isn't base64. */
export declare function fromBase64(text: string): Uint8Array | null;
/** Bytes to base64 (RFC 4648, padded). */
export declare function toBase64(bytes: Uint8Array): string;
/**
 * A WAV file's sound: PCM of 8, 16, 24 or 32 bits, or 32-bit float (format 1, 3, or 0xFFFE extensible of either), mono or
 * stereo (more channels: the first two). Throws, saying why, on anything else.
 */
export declare function readWav(bytes: Uint8Array): Sound;
