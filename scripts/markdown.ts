import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkFrontmatter from 'remark-frontmatter';
import remarkStringify from 'remark-stringify';
import { visit } from 'unist-util-visit';
import type { Definition, Root, Text } from 'mdast';
import { InputError } from './errors';
import { redactPrivateValues } from './privacy';

export const markdown = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkFrontmatter)
  .use(remarkStringify);

export interface ProtectedNode {
  kind: 'code' | 'inlineCode' | 'html' | 'image' | 'link' | 'definition';
  value: string;
  lang?: string | null;
  meta?: string | null;
  line: number;
}

export interface ProtectedDifference {
  change: 'missing' | 'added';
  node: ProtectedNode;
}

export function protectedNodes(source: string): ProtectedNode[] {
  const tree = markdown.parse(source);
  const definitions = new Map<string, Definition>();
  const used = new Set<string>();
  const identifier = (value: string) =>
    value.trim().replace(/\s+/g, ' ').toLowerCase().toUpperCase();
  visit(tree, 'definition', (node) => {
    const key = identifier(node.identifier);
    // CommonMark resolves duplicate definitions using the first occurrence.
    if (!definitions.has(key)) definitions.set(key, node);
  });
  const values: ProtectedNode[] = [];
  visit(tree, (node) => {
    const line = node.position?.start.line ?? 1;
    switch (node.type) {
      case 'code':
        values.push({
          kind: node.type,
          value: node.value,
          lang: node.lang ?? null,
          meta: node.meta ?? null,
          line,
        });
        break;
      case 'inlineCode':
      case 'html':
        values.push({ kind: node.type, value: node.value, line });
        break;
      case 'image':
      case 'link':
        values.push({ kind: node.type, value: node.url, line });
        break;
      case 'imageReference':
      case 'linkReference': {
        const key = identifier(node.identifier);
        const definition = definitions.get(key);
        if (!definition) throw new InputError('Unresolved Markdown reference.');
        used.add(key);
        values.push({
          kind: node.type === 'imageReference' ? 'image' : 'link',
          value: definition.url,
          line,
        });
        break;
      }
    }
  });
  // Used definitions are counted at each reference, not again at their declaration.
  for (const [key, node] of definitions) {
    if (!used.has(key))
      values.push({
        kind: 'definition',
        value: node.url,
        line: node.position?.start.line ?? 1,
      });
  }
  return values;
}

export function protectedDifferences(
  original: string,
  translation: string,
): ProtectedDifference[] {
  const key = ({ kind, value, lang, meta }: ProtectedNode) =>
    JSON.stringify([kind, value, lang, meta]);
  const remaining = new Map<string, ProtectedNode[]>();
  for (const node of protectedNodes(translation)) {
    const signature = key(node);
    const bucket = remaining.get(signature) ?? [];
    bucket.push(node);
    remaining.set(signature, bucket);
  }
  const differences: ProtectedDifference[] = [];
  // Count occurrences, independent of prose word order; never collapse duplicates into a set.
  for (const node of protectedNodes(original)) {
    const bucket = remaining.get(key(node));
    if (bucket?.length) bucket.pop();
    else differences.push({ change: 'missing', node });
  }
  for (const bucket of remaining.values()) {
    for (const node of bucket) differences.push({ change: 'added', node });
  }
  return differences;
}

export function formatProtectedDifferences(
  differences: ProtectedDifference[],
): string {
  const quote = (value: string) => {
    const safe = JSON.stringify(redactPrivateValues(value));
    return safe.length > 240 ? safe.slice(0, 240) + '...' : safe;
  };
  return differences
    .map(({ change, node }) => {
      const location = change === 'missing' ? 'original' : 'translation';
      const metadata =
        node.kind === 'code'
          ? ` lang=${quote(node.lang ?? '')} meta=${quote(node.meta ?? '')}`
          : '';
      return `${change} ${node.kind} (${location}:${node.line}): ${quote(node.value)}${metadata}`;
    })
    .join('\n');
}

export class ProtectedContentError extends InputError {
  constructor(readonly differences: ProtectedDifference[]) {
    const shown = differences.slice(0, 20);
    super(
      `Codex changed protected content; refusing to publish (${differences.length} differences).\n${formatProtectedDifferences(shown)}${differences.length > shown.length ? '\nFurther differences are in the protected-diff artifact.' : ''}`,
    );
  }
}

export function assertProtectedContent(
  original: string,
  translation: string,
): void {
  const differences = protectedDifferences(original, translation);
  if (differences.length) throw new ProtectedContentError(differences);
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
