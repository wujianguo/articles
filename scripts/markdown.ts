import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkFrontmatter from 'remark-frontmatter';
import remarkStringify from 'remark-stringify';
import { visit } from 'unist-util-visit';
import type { Root, Text } from 'mdast';
import { InputError } from './errors';

export const markdown = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkFrontmatter)
  .use(remarkStringify);

export function assertProtectedContent(
  original: string,
  translation: string,
): void {
  const protectedValues = (source: string): string[] => {
    const values: string[] = [];
    visit(markdown.parse(source), (node) => {
      switch (node.type) {
        case 'code':
          values.push(
            JSON.stringify([node.type, node.lang, node.meta, node.value]),
          );
          break;
        case 'inlineCode':
        case 'html':
          values.push(JSON.stringify([node.type, node.value]));
          break;
        case 'image':
          values.push(
            JSON.stringify([node.type, node.url, node.alt, node.title]),
          );
          break;
        case 'link':
        case 'definition':
          values.push(JSON.stringify([node.type, node.url]));
          break;
        case 'imageReference':
        case 'linkReference':
          values.push(JSON.stringify([node.type, node.identifier]));
          break;
      }
    });
    return values;
  };
  if (
    JSON.stringify(protectedValues(original)) !==
    JSON.stringify(protectedValues(translation))
  )
    throw new InputError(
      'Codex changed protected code, URLs or media references; refusing to publish.',
    );
}
export interface Segment {
  id: number;
  text: string;
  start: number;
  end: number;
}

export function segments(source: string): Segment[] {
  const result: Segment[] = [];
  visit(markdown.parse(source), 'text', (node) => {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (start === undefined || end === undefined)
      throw new InputError('Missing Markdown source positions.');
    if (node.value.trim())
      result.push({ id: result.length, text: node.value, start, end });
  });
  return result;
}

export function applyTranslations(
  source: string,
  parts: Segment[],
  values: string[],
): string {
  if (parts.length !== values.length)
    throw new InputError('Translation segment count mismatch.');
  let result = source;
  for (let i = parts.length - 1; i >= 0; i--) {
    const part = parts[i];
    const value = values[i];
    if (!part || !value?.trim() || /[\r\n]/.test(value))
      throw new InputError('Invalid translation segment.');
    // Replace only prose offsets. Code, URLs, HTML media and Markdown delimiters stay byte-identical.
    const text: Text = { type: 'text', value: value.trim() };
    const root: Root = {
      type: 'root',
      children: [{ type: 'paragraph', children: [text] }],
    };
    const escaped = String(markdown.stringify(root)).trim();
    const leading = /^\s*/.exec(part.text)?.[0] ?? '';
    const trailing = /\s*$/.exec(part.text)?.[0] ?? '';
    result =
      result.slice(0, part.start) +
      leading +
      escaped +
      trailing +
      result.slice(part.end);
  }
  return result;
}

export function chunks(parts: Segment[], limit = 10000): Segment[][] {
  const result: Segment[][] = [];
  let current: Segment[] = [];
  let length = 0;
  for (const part of parts) {
    if (part.text.length > limit)
      throw new InputError(
        'A prose block exceeds 10000 characters; split it before translation.',
      );
    if (length + part.text.length > limit && current.length) {
      result.push(current);
      current = [];
      length = 0;
    }
    current.push(part);
    length += part.text.length;
  }
  if (current.length) result.push(current);
  return result;
}
