/**
 * A text carried in a link (decision 137): its UTF-8 deflated (`deflate-raw`) and written in base64url, so a link of a
 * page's block, as edited, holds the text itself and needs no server. Cell studio opens the same form from its own
 * address, `#cells=` and the text so written.
 */

/** The site's address for a text: a page of one block (`#/shared/…`), relative to where the site is served. */
export const SHARED = '#/shared/';
/** Cell studio's address, where `#cells=` opens a text. */
export const STUDIO = 'https://yggi.github.io/cell-studio/';

const toBase64url = (bytes: Uint8Array) => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromBase64url = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function through(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([bytes.slice().buffer as ArrayBuffer]).stream().pipeThrough(stream)).arrayBuffer());
}

/** A text as a link's part. */
export async function encodeText(text: string): Promise<string> {
  return toBase64url(await through(new TextEncoder().encode(text), new CompressionStream('deflate-raw')));
}

/** A link's part as its text; null where it isn't one. */
export async function decodeText(part: string): Promise<string | null> {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(await through(fromBase64url(part), new DecompressionStream('deflate-raw')));
  } catch {
    return null;
  }
}
