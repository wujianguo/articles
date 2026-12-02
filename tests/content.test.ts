import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { z } from 'zod';
import { assertProtectedContent, protectedNodes } from '../scripts/markdown';
import { renderMarkdown } from '../src/lib/markdown';

const recordSchema = z.object({
  sourceUrl: z.url(),
  original: z.string(),
  translation: z.string(),
});
const manifestSchema = z.object({
  sourceUrl: z.url(),
  imported: z
    .object({
      original: z.string(),
      translation: z.string(),
      files: z.record(z.string(), z.string().regex(/^[a-f0-9]{64}$/)),
    })
    .optional(),
  media: z.array(
    z.object({
      original: z.string(),
      local: z.string().nullable(),
      status: z.enum(['downloaded', 'external-embed']),
      sha256: z.string().optional(),
    }),
  ),
});

function within(root: string, file: string): string {
  const resolved = path.resolve(root, file);
  assert.ok(resolved.startsWith(path.resolve(root) + path.sep));
  return resolved;
}

const hash = (bytes: Uint8Array) =>
  createHash('sha256').update(bytes).digest('hex');

// Run on real content in both PR validation and the final Pages build.
for (const file of await readdir('src/content/articles')) {
  if (!file.endsWith('.json')) continue;
  test(`published content preserves source and shared media: ${file}`, async () => {
    const slug = file.slice(0, -5);
    const folder = path.join('sources', slug);
    const record = recordSchema.parse(
      JSON.parse(
        await readFile(path.join('src/content/articles', file), 'utf8'),
      ),
    );
    const manifest = manifestSchema.parse(
      JSON.parse(await readFile(path.join(folder, 'manifest.json'), 'utf8')),
    );
    assert.equal(record.sourceUrl, manifest.sourceUrl);
    assert.equal(
      record.original,
      await readFile(path.join(folder, 'original.md'), 'utf8'),
    );
    assert.equal(
      record.translation,
      await readFile(path.join(folder, 'translation.md'), 'utf8'),
    );
    const imported = manifest.imported;
    if (imported) {
      for (const [name, digest] of Object.entries(imported.files)) {
        assert.equal(hash(await readFile(within(folder, name))), digest, name);
      }
      for (const language of ['original', 'translation'] as const) {
        const name: string = imported[language];
        assert.ok(imported.files[name], 'Imported edition must have a hash');
        let raw = await readFile(within(folder, name), 'utf8');
        raw = raw.replace(/^---\n[\s\S]*?\n---\n/, '');
        for (const media of manifest.media) {
          assert.ok(media.local);
          raw = raw
            .replaceAll(`(${media.original})`, `(${media.local})`)
            .replaceAll(`="${media.original}"`, `="${media.local}"`);
        }
        assert.equal(
          record[language],
          raw,
          'Only metadata/media paths may change',
        );
      }
      // Existing translations retain their formatting and localized HTML labels.
      const code = (text: string) =>
        protectedNodes(text)
          .filter((node) => node.kind === 'code')
          .map(({ value, lang, meta }) => ({ value, lang, meta }));
      assert.deepEqual(code(record.original), code(record.translation));
    } else {
      assertProtectedContent(record.original, record.translation);
    }

    const mediaPaths = new Set<string>();
    for (const media of manifest.media) {
      if (media.status === 'external-embed') continue;
      const local = media.local;
      assert.ok(local);
      assert.ok(local.startsWith(`/articles/media/${slug}/`));
      assert.ok(media.sha256);
      assert.equal(
        hash(
          await readFile(within('public', local.slice('/articles/'.length))),
        ),
        media.sha256,
      );
      mediaPaths.add(local);
    }
    const destinations: string[][] = [];
    for (const language of ['original', 'translation'] as const) {
      const dom = new JSDOM(await renderMarkdown(record[language]));
      const links: string[] = [];
      const used = new Set<string>();
      for (const element of dom.window.document.querySelectorAll(
        '[src], [poster], a[href]',
      )) {
        for (const attr of ['src', 'poster', 'href']) {
          const value = element.getAttribute(attr);
          if (!value) continue;
          links.push(value);
          if (value.startsWith('/articles/media/')) {
            assert.ok(
              mediaPaths.has(value),
              `Missing media manifest entry: ${value}`,
            );
            used.add(value);
          } else {
            assert.ok(
              !/^(images|media)\//.test(value),
              `Unmapped media: ${value}`,
            );
          }
        }
      }
      assert.deepEqual(
        used,
        mediaPaths,
        'Both editions must render every shared media file',
      );
      destinations.push(links.sort());
      dom.window.close();
    }
    assert.deepEqual(
      destinations[0],
      destinations[1],
      'Preserve all rendered URLs and media',
    );
  });
}
