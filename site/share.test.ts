// A text carried in a link (decision 137): written and read back as it was, and a part that isn't one read as none.
import { describe, expect, it } from 'vitest';
import { decodeText, encodeText } from './share';

describe('a text in a link', () => {
  it('reads back as it was written, in characters a URL keeps as they are', async () => {
    const text = '&tune step=8n 0 2 4 7 # a tune: ä ö ü ♭\n&out map=sample [&tune * &(s=tri loop=C4) * .5]';
    const part = await encodeText(text);
    expect(part).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(await decodeText(part)).toBe(text);
  });

  it('is shorter than the text for a piece of any size', async () => {
    const text = Array.from({ length: 40 }, (_, i) => `&v${i} s=sine loop=C4 env=&(map=adsr .01 .2 .5 .3)`).join('\n');
    expect((await encodeText(text)).length).toBeLessThan(text.length / 3);
  });

  it('reads a part that is not one as none', async () => {
    expect(await decodeText('not-a-text')).toBeNull();
  });
});
