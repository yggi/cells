/**
 * A page's Markdown as HTML (decision 137): its links routed (`links.ts`), its headings anchored as GitHub anchors
 * them, its ```cells fences left as empty places for blocks (`.cell-slot`), filled once the language has loaded.
 */
import { marked, type Tokens } from 'marked';
import { linkTo, slug } from './links';

export function escape(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** A file's frontmatter cut off: what the page renders. */
export function withoutFrontmatter(markdown: string): string {
  return markdown.replace(/^---\n[\s\S]*?\n---\n/, '');
}

/** `markdown`, the file at `path` in the repository, as HTML. */
export function render(markdown: string, path: string): string {
  const renderer = new marked.Renderer();
  renderer.code = ({ text, lang }: Tokens.Code) => (lang === 'cells' ? '<div class="cell-slot"></div>' : `<pre><code>${escape(text)}</code></pre>`);
  renderer.heading = function ({ tokens, depth }: Tokens.Heading) {
    const inner = this.parser.parseInline(tokens);
    return `<h${depth} id="${slug(inner)}">${inner}</h${depth}>`;
  };
  const link = renderer.link.bind(renderer);
  renderer.link = (token: Tokens.Link) => link({ ...token, href: linkTo(token.href, path) });
  return marked.parse(withoutFrontmatter(markdown), { renderer, async: false });
}
