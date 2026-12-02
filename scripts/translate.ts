import { createHash } from 'node:crypto';
import { access, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { InputError } from './errors';
import { loadSource, archiveMedia } from './source';
import { assertProtectedContent, ProtectedContentError } from './markdown';
import { redactPrivateValues } from './privacy';
import { providerConfig, translateWithCodex } from './codex';
import type { CodexExecutor } from './codex';

export async function run(execute?: CodexExecutor): Promise<void> {
  providerConfig();
  const diagnostics = 'translation-diagnostics';
  await rm(diagnostics, { recursive: true, force: true });
  const input = process.env['ARTICLE_SOURCE']?.trim();
  if (!input)
    throw new InputError(
      'ARTICLE_SOURCE is required: a public URL or a file under inputs/.',
    );
  const source = await loadSource(
    input,
    process.env['ARTICLE_ORIGINAL_URL']?.trim(),
  );
  if (source.markdown.length > 180000)
    throw new InputError(
      'Article exceeds 180000 characters; split into separate articles.',
    );
  const slug =
    process.env['ARTICLE_SLUG']?.trim() ||
    `article-${createHash('sha256').update(input).digest('hex').slice(0, 12)}`;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 80)
    throw new InputError(
      'Slug must be at most 80 lowercase letters, digits and hyphens.',
    );
  const destination = path.join('src/content/articles', `${slug}.json`);
  let exists = true;
  try {
    await access(destination);
  } catch {
    exists = false;
  }
  if (exists)
    throw new InputError(
      'This article slug already exists. Choose a new slug; existing articles are never overwritten.',
    );
  const { original, media } = await archiveMedia(source, slug);
  const result = await translateWithCodex(original, source.title, execute);
  const { translation } = result;
  try {
    assertProtectedContent(original, translation);
  } catch (error: unknown) {
    if (error instanceof ProtectedContentError) {
      // Only article data and structured differences; never archive the Codex workspace or logs.
      await mkdir(diagnostics, { recursive: true });
      await writeFile(
        path.join(diagnostics, 'original.md'),
        redactPrivateValues(original),
      );
      await writeFile(
        path.join(diagnostics, 'translation.md'),
        redactPrivateValues(translation),
      );
      await writeFile(
        path.join(diagnostics, 'protected-diff.json'),
        JSON.stringify(
          error.differences,
          (_key: string, value: unknown) =>
            typeof value === 'string' ? redactPrivateValues(value) : value,
          2,
        ) + '\n',
      );
    }
    throw error;
  }
  const folder = path.join('sources', slug);
  await mkdir(folder, { recursive: true });
  const record = {
    title: result.title,
    titleEn: source.title,
    date: new Date().toISOString().slice(0, 10),
    sourceUrl: source.sourceUrl,
    original,
    translation,
  };
  await mkdir('src/content/articles', { recursive: true });
  await writeFile(destination, JSON.stringify(record, null, 2) + '\n');
  await writeFile(path.join(folder, `source.${source.format}`), source.raw);
  await writeFile(path.join(folder, 'original.md'), original);
  await writeFile(path.join(folder, 'translation.md'), translation);
  await writeFile(path.join(folder, '01-analysis.md'), result.analysis);
  await writeFile(path.join(folder, '02-prompt.md'), result.prompt);
  if (result.chunks.length) {
    await mkdir(path.join(folder, 'chunks'));
    for (const chunk of result.chunks)
      await writeFile(path.join(folder, 'chunks', chunk.name), chunk.content);
  }
  await writeFile(
    path.join(folder, 'manifest.json'),
    JSON.stringify(
      {
        sourceUrl: source.sourceUrl,
        model: result.model,
        media,
        note: 'Media pixels/audio/video are unchanged. Embedded players are source links; review external-embed entries. Review text-heavy images in their original language.',
      },
      null,
      2,
    ) + '\n',
  );
  console.log(
    `Prepared article ${slug}; ${media.filter((item) => item.status === 'downloaded').length} media archived; ${media.filter((item) => item.status === 'external-embed').length} external embeds require review. No merge performed.`,
  );
}
