import { readFile, realpath, stat, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Readability } from '@mozilla/readability';
import { JSDOM } from 'jsdom';
import Turndown from 'turndown';
import { gfm } from 'turndown-plugin-gfm';
import { visit } from 'unist-util-visit';
import { isMap, parseDocument } from 'yaml';
import type { Root, RootContent } from 'mdast';
import { markdown } from './markdown';
import { download } from './network';
import { InputError } from './errors';

export interface Source {
  raw: string;
  markdown: string;
  title: string;
  sourceUrl: string;
  base: string;
  format: string;
}
export interface Media {
  original: string;
  local: string | null;
  status: 'downloaded' | 'external-embed';
  sha256?: string;
}

export async function inputFile(filename: string): Promise<string> {
  const root = await realpath('inputs');
  const candidate = await realpath(filename);
  if (
    !candidate.startsWith(root + path.sep) ||
    !(await stat(candidate)).isFile()
  )
    throw new InputError(
      'File inputs and local media must be regular files inside inputs/.',
    );
  return candidate;
}

export function htmlToMarkdown(
  html: string,
  base: string,
): { markdown: string; title: string } {
  const dom = new JSDOM(html, { url: base });
  const document = dom.window.document;
  document
    .querySelectorAll('script,style,noscript,form,nav,header,footer')
    .forEach((element) => element.remove());
  document.querySelectorAll('img').forEach((img) => {
    const src =
      img.getAttribute('data-src') ??
      img.getAttribute('data-original') ??
      img.getAttribute('src') ??
      img.getAttribute('srcset')?.split(',').at(-1)?.trim().split(/\s+/)[0];
    if (src) img.setAttribute('src', new URL(src, base).href);
    img.removeAttribute('srcset');
  });
  const media = new Map<string, string>();
  document.querySelectorAll('video,audio,iframe').forEach((element, index) => {
    const key = `ARTICLEMEDIA${index}PLACEHOLDER`;
    const replacement = document.createElement('p');
    replacement.textContent = key;
    media.set(key, element.outerHTML);
    element.replaceWith(replacement);
  });
  const articleElement = document.querySelector('article, main');
  const article = articleElement
    ? {
        content: articleElement.innerHTML,
        title: document.querySelector('h1')?.textContent ?? document.title,
      }
    : new Readability(document).parse();
  if (!article?.content)
    throw new InputError(
      'No readable article found. Supply a Markdown or HTML file in inputs/.',
    );
  const converter = new Turndown({
    codeBlockStyle: 'fenced',
    headingStyle: 'atx',
  });
  converter.use(gfm);
  let content = converter.turndown(article.content);
  for (const [key, value] of media) content = content.replace(key, value);
  dom.window.close();
  return {
    markdown: content,
    title: article.title?.trim() || 'Untitled article',
  };
}

export async function loadSource(
  input: string,
  originalUrl?: string,
): Promise<Source> {
  let raw: string;
  let base: string;
  let format: string;
  let sourceUrl: string;
  if (/^https?:\/\//i.test(input)) {
    const response = await download(input, 5 * 1024 * 1024);
    raw = response.bytes.toString('utf8');
    base = response.url;
    sourceUrl = input;
    format = response.type.includes('html') ? 'html' : 'md';
  } else {
    const filename = await inputFile(input);
    if ((await stat(filename)).size > 5 * 1024 * 1024)
      throw new InputError('Source exceeds 5 MiB.');
    format = path.extname(filename).slice(1).toLowerCase();
    if (!['md', 'txt', 'html', 'htm'].includes(format))
      throw new InputError('Supported input files: .md, .txt, .html.');
    raw = await readFile(filename, 'utf8');
    base = pathToFileURL(filename).href;
    const relative = path
      .relative(process.cwd(), filename)
      .split(path.sep)
      .map(encodeURIComponent)
      .join('/');
    sourceUrl =
      originalUrl ||
      `https://github.com/wujianguo/articles/blob/${process.env['GITHUB_SHA'] || 'main'}/${relative}`;
  }
  if (!['https:', 'http:'].includes(new URL(sourceUrl).protocol))
    throw new InputError('Original URL must be HTTP(S).');
  const parsed = ['html', 'htm'].includes(format)
    ? htmlToMarkdown(raw, base)
    : {
        markdown: raw,
        title: markdownTitle(raw),
      };
  if (!parsed.markdown.trim()) throw new InputError('Source article is empty.');
  return { raw, base, format, sourceUrl, ...parsed };
}

function markdownTitle(raw: string): string {
  const frontmatter = markdown.parse(raw).children[0];
  if (frontmatter?.type === 'yaml') {
    const document = parseDocument(frontmatter.value);
    if (document.errors.length === 0 && isMap(document.contents)) {
      const title: unknown = document.get('title');
      if (typeof title === 'string' && title.trim()) return title.trim();
    }
  }
  const body =
    frontmatter?.type === 'yaml'
      ? raw.slice(frontmatter.position?.end.offset ?? 0)
      : raw;
  return /^#\s+(.+)$/m.exec(body)?.[1] ?? 'Untitled article';
}

const extensions: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/avif': '.avif',
  'image/svg+xml': '.svg',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
  'audio/mpeg': '.mp3',
  'audio/mp4': '.m4a',
  'audio/ogg': '.ogg',
  'audio/wav': '.wav',
};
const allowedExtensions = new Set(Object.values(extensions));

export async function archiveMedia(
  source: Source,
  slug: string,
): Promise<{ original: string; media: Media[] }> {
  const tree = markdown.parse(source.markdown);
  // CommonMark treats video/audio/iframe as inline HTML and splits opening/closing tags.
  // Join their source spans before archiving, without touching examples inside code blocks.
  visit(tree, 'paragraph', (paragraph) => {
    for (let index = 0; index < paragraph.children.length; index++) {
      const first = paragraph.children[index];
      if (first?.type !== 'html') continue;
      const tag = /^<(video|audio|iframe)\b/i.exec(first.value)?.[1];
      if (!tag || first.value.includes(`</${tag}>`)) continue;
      const endIndex = paragraph.children.findIndex(
        (child, childIndex) =>
          childIndex > index &&
          child.type === 'html' &&
          new RegExp(`</${tag}\\s*>`, 'i').test(child.value),
      );
      const last = paragraph.children[endIndex];
      const start = first.position?.start.offset;
      const end = last?.position?.end.offset;
      if (endIndex < 0 || start === undefined || end === undefined)
        throw new InputError('Media element is missing a closing tag.');
      paragraph.children.splice(index, endIndex - index + 1, {
        type: 'html',
        value: source.markdown.slice(start, end),
      });
    }
  });
  const media: Media[] = [];
  const cached = new Map<string, string>();
  let total = 0;
  const folder = path.join('public', 'media', slug);
  const absolute = (value: string): string => new URL(value, source.base).href;
  async function archive(value: string): Promise<string> {
    const url = absolute(value);
    const existing = cached.get(url);
    if (existing) return existing;
    if (cached.size >= 100)
      throw new InputError('Article exceeds 100 media files.');
    let bytes: Buffer;
    let extension: string;
    if (url.startsWith('file:')) {
      const filename = await inputFile(fileURLToPath(url));
      if ((await stat(filename)).size > 40 * 1024 * 1024)
        throw new InputError('Media exceeds 40 MiB.');
      bytes = await readFile(filename);
      extension = path.extname(filename).toLowerCase();
    } else {
      const response = await download(url, 40 * 1024 * 1024);
      bytes = response.bytes;
      extension =
        extensions[response.type] ??
        path.extname(new URL(url).pathname).toLowerCase();
    }
    if (!allowedExtensions.has(extension))
      throw new InputError(
        'Unsupported media type; provide a direct image, audio or video file.',
      );
    total += bytes.length;
    if (total > 200 * 1024 * 1024)
      throw new InputError('Article media exceeds 200 MiB.');
    const hash = createHash('sha256').update(bytes).digest('hex');
    const filename = `${hash.slice(0, 20)}${extension}`;
    await mkdir(folder, { recursive: true });
    await writeFile(path.join(folder, filename), bytes);
    const local = `/articles/media/${slug}/${filename}`;
    const original = url.startsWith('file:')
      ? path
          .relative(process.cwd(), fileURLToPath(url))
          .split(path.sep)
          .join('/')
      : url;
    media.push({ original, local, status: 'downloaded', sha256: hash });
    cached.set(url, local);
    return local;
  }
  const imageDefinitions = new Set<string>();
  visit(tree, 'imageReference', (node) => {
    imageDefinitions.add(node.identifier);
  });
  // Collect nodes first: unist visit callbacks are synchronous.
  const nodes: Array<Root | RootContent> = [];
  visit(tree, (node) => {
    nodes.push(node);
  });
  for (const node of nodes) {
    if (node.type === 'image') node.url = await archive(node.url);
    if (node.type === 'definition' && imageDefinitions.has(node.identifier))
      node.url = await archive(node.url);
    else if (node.type === 'definition' || node.type === 'link') {
      if (/\.(mp4|webm|mp3|m4a|ogg|wav)(\?|$)/i.test(node.url))
        node.url = await archive(node.url);
      else if (!node.url.startsWith('#') && !node.url.startsWith('mailto:')) {
        const url = absolute(node.url);
        node.url = url.startsWith('file:')
          ? new URL(node.url, source.sourceUrl).href
          : url;
      }
    }
    if (node.type === 'html') {
      const dom = new JSDOM(node.value);
      const doc = dom.window.document;
      if (doc.querySelector('iframe')) {
        const src = doc.querySelector('iframe')?.getAttribute('src');
        if (!src) throw new InputError('Embedded media has no source.');
        const url = absolute(src);
        if (!/^https?:/.test(url))
          throw new InputError('Unsupported embedded media URL.');
        media.push({ original: url, local: null, status: 'external-embed' });
        const link = doc.createElement('a');
        link.href = url;
        link.textContent = 'Embedded media (original source)';
        node.value = link.outerHTML;
      } else {
        const element = doc.querySelector('video,audio,img');
        if (!element)
          throw new InputError(
            'Raw HTML in Markdown must be an image, video or audio element; supply an HTML file for other markup.',
          );
        const clean = doc.createElement(element.tagName.toLowerCase());
        for (const attr of ['src', 'poster']) {
          const value = element.getAttribute(attr);
          if (value) clean.setAttribute(attr, await archive(value));
        }
        if (element.tagName === 'IMG')
          clean.setAttribute('alt', element.getAttribute('alt') ?? '');
        else {
          clean.setAttribute('controls', '');
          clean.setAttribute('preload', 'metadata');
        }
        for (const child of element.querySelectorAll('source')) {
          const src = child.getAttribute('src');
          if (!src) continue;
          const item = doc.createElement('source');
          item.setAttribute('src', await archive(src));
          clean.append(item);
        }
        if (!clean.getAttribute('src') && !clean.querySelector('source'))
          throw new InputError('Media has no downloadable source.');
        node.value = clean.outerHTML;
      }
      dom.window.close();
    }
  }
  return { original: String(markdown.stringify(tree)), media };
}
