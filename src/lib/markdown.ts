import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkRehype from 'remark-rehype';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import rehypeStringify from 'rehype-stringify';

export async function renderMarkdown(markdown: string): Promise<string> {
  const result = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeRaw)
    .use(rehypeSanitize, {
      ...defaultSchema,
      tagNames: [...(defaultSchema.tagNames ?? []), 'video', 'audio', 'source'],
      attributes: {
        ...defaultSchema.attributes,
        video: ['src', 'controls', 'poster', 'preload', 'playsInline'],
        audio: ['src', 'controls', 'preload'],
        source: ['src', 'type'],
      },
    })
    .use(rehypeStringify)
    .process(markdown);
  return String(result);
}
