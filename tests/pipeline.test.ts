import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cp,
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  symlink,
  rm,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import {
  segments,
  applyTranslations,
  chunks,
  markdown,
} from '../scripts/markdown';
import { publicAddress } from '../scripts/network';
import { htmlToMarkdown, inputFile } from '../scripts/source';
import { providerConfig } from '../scripts/codex';
import type { CodexExecutor } from '../scripts/codex';
import { run } from '../scripts/translate';
import { renderMarkdown } from '../src/lib/markdown';
import { visit } from 'unist-util-visit';

test('translation preserves code, URLs, images and formatting delimiters', () => {
  const source =
    '# Heading\n\nHello **world** and [a link](https://example.com/a?q=1).\n\n![Keep English](/articles/media/photo.png)\n\n```ts\nconst label = "Do not translate";\n```\n\nUse `example()` today.\n\n<video src="/articles/media/demo.mp4" controls></video>\n';
  const parts = segments(source);
  const translated = applyTranslations(
    source,
    parts,
    parts.map(() => '中文内容'),
  );
  assert.ok(
    translated.includes('```ts\nconst label = "Do not translate";\n```'),
  );
  assert.ok(translated.includes('`example()`'));
  assert.ok(translated.includes('https://example.com/a?q=1'));
  assert.ok(translated.includes('![Keep English](/articles/media/photo.png)'));
  assert.ok(
    translated.includes(
      '<video src="/articles/media/demo.mp4" controls></video>',
    ),
  );
  assert.throws(() => applyTranslations(source, parts, []));
  assert.throws(() =>
    applyTranslations(
      source,
      parts,
      parts.map(() => 'line\nbreak'),
    ),
  );
  assert.ok(chunks(parts, 30).length > 1);
});

test('rendering removes executable HTML and preserves media', async () => {
  const html = await renderMarkdown(
    '<script>alert(1)</script>\n\n<img src="/articles/media/a.png" onerror="alert(1)">\n\n<video src="/articles/media/a.mp4" controls></video>\n\n[bad](javascript:alert(1))',
  );
  assert.ok(!html.includes('<script'));
  assert.ok(!html.includes('onerror'));
  assert.ok(!html.includes('javascript:'));
  assert.ok(html.includes('<video'));
});

test('HTML extraction preserves article code, tables and video', () => {
  const result = htmlToMarkdown(
    '<html><title>A test</title><body><nav>Navigation</nav><article><h1>A test</h1><p>A clear introduction.</p><pre><code>const x = 1;</code></pre><table><thead><tr><th>Term</th></tr></thead><tbody><tr><td>Value</td></tr></tbody></table><video src="clip.mp4" controls></video></article></body></html>',
    'https://example.com/post/',
  );
  assert.ok(!result.markdown.includes('Navigation'));
  assert.ok(result.markdown.includes('const x = 1;'));
  assert.ok(result.markdown.includes('| Term |'));
  assert.ok(result.markdown.includes('<video'));
});

test('rejects private addresses', () => {
  for (const address of [
    '127.0.0.1',
    '10.1.1.1',
    '169.254.169.254',
    '192.168.1.1',
    '172.16.0.1',
    '100.64.0.1',
    '::1',
  ])
    assert.equal(publicAddress(address), false);
  assert.equal(publicAddress('8.8.8.8'), true);
});

test('file-to-article pipeline with mocked model preserves media and original; refuses overwrite and symlink escape', async (t) => {
  const previous = process.cwd();
  const folder = await mkdtemp(path.join(tmpdir(), 'articles-test-'));
  const env = { ...process.env };
  t.after(async () => {
    process.chdir(previous);
    process.env = env;
    await rm(folder, { recursive: true, force: true });
  });
  process.chdir(folder);
  await mkdir('inputs');
  await cp(path.join(previous, '.agents'), '.agents', { recursive: true });
  await cp(path.join(previous, '.baoyu-skills'), '.baoyu-skills', {
    recursive: true,
  });
  const original =
    '# Example\n\nHello **reader**.\n\n![English label](image.png)\n\n```js\nconsole.log("English");\n```\n\n<video src="clip.mp4" controls></video>\n';
  await writeFile('inputs/example.md', original);
  const picture = Buffer.from('synthetic image bytes');
  const video = Buffer.from('synthetic video bytes');
  await writeFile('inputs/image.png', picture);
  await writeFile('inputs/clip.mp4', video);
  await writeFile('outside.md', 'Not an article input');
  await symlink(path.join(folder, 'outside.md'), 'inputs/escape.md');
  await assert.rejects(inputFile('inputs/escape.md'), /inside inputs/);
  delete process.env['CODEX_PROVIDER_API_KEY'];
  delete process.env['CODEX_PROVIDER_BASE_URL'];
  assert.throws(
    providerConfig,
    /CODEX_PROVIDER_API_KEY, CODEX_PROVIDER_BASE_URL/,
  );
  await assert.rejects(
    run(),
    /CODEX_PROVIDER_API_KEY, CODEX_PROVIDER_BASE_URL/,
  );
  process.env['CODEX_PROVIDER_API_KEY'] = 'fixture-only-not-a-credential';
  process.env['CODEX_PROVIDER_BASE_URL'] = 'https://provider.invalid/v1';
  process.env['ARTICLE_SOURCE'] = 'inputs/example.md';
  process.env['ARTICLE_SLUG'] = 'example';
  process.env['ARTICLE_ORIGINAL_URL'] = 'https://example.com/original';
  const execute: CodexExecutor = async ({ cwd, args, prompt }) => {
    assert.ok(args.includes('exec'));
    assert.ok(prompt.includes('$baoyu-translate'));
    assert.ok(
      (
        await readFile(
          path.join(cwd, '.agents/skills/baoyu-translate/SKILL.md'),
          'utf8',
        )
      ).includes('version: 1.117.3'),
    );
    const english = await readFile(path.join(cwd, 'article.md'), 'utf8');
    const parts = segments(english);
    await mkdir(path.join(cwd, 'article-zh-CN'));
    await writeFile(
      path.join(cwd, 'article-zh-CN/translation.md'),
      applyTranslations(
        english,
        parts,
        parts.map(() => '中文示例'),
      ),
    );
    await writeFile(
      path.join(cwd, 'article-zh-CN/01-analysis.md'),
      'Fixture analysis',
    );
    await writeFile(
      path.join(cwd, 'article-zh-CN/02-prompt.md'),
      'Fixture prompt',
    );
    await writeFile(
      path.join(cwd, 'article-zh-CN/metadata.json'),
      JSON.stringify({ title: '示例' }),
    );
  };
  t.mock.method(globalThis, 'fetch', async (url: unknown) => {
    const address = String(url);
    if (address.startsWith('https://8.8.8.8/')) {
      if (address.endsWith('/image.png'))
        return new Response(picture, {
          headers: { 'content-type': 'image/png' },
        });
      if (address.endsWith('/clip.mp4'))
        return new Response(video, {
          headers: { 'content-type': 'video/mp4' },
        });
      return new Response(
        '<article><h1>URL fixture</h1><p>A fictional URL article.</p><img src="image.png" alt="English"><video controls><source src="clip.mp4"></video><iframe src="https://example.com/player"></iframe></article>',
        { headers: { 'content-type': 'text/html' } },
      );
    }
    throw new Error(
      'Unexpected network request; models must run through Codex',
    );
  });
  await run(execute);
  assert.equal(await readFile('sources/example/source.md', 'utf8'), original);
  const article = z
    .object({
      original: z.string(),
      translation: z.string(),
      sourceUrl: z.string(),
    })
    .parse(
      JSON.parse(await readFile('src/content/articles/example.json', 'utf8')),
    );
  assert.equal(article.sourceUrl, 'https://example.com/original');
  const originalCodes: string[] = [];
  const translatedCodes: string[] = [];
  visit(markdown.parse(article.original), 'code', (node) => {
    originalCodes.push(node.value);
  });
  visit(markdown.parse(article.translation), 'code', (node) => {
    translatedCodes.push(node.value);
  });
  assert.deepEqual(translatedCodes, originalCodes);
  const manifest = z
    .object({ media: z.array(z.object({ local: z.string() })) })
    .parse(JSON.parse(await readFile('sources/example/manifest.json', 'utf8')));
  assert.equal(manifest.media.length, 2);
  for (const [index, item] of manifest.media.entries()) {
    const bytes = await readFile(
      path.join('public', item.local.replace('/articles/', '')),
    );
    assert.deepEqual(bytes, index === 0 ? picture : video);
    assert.ok(article.original.includes(item.local));
    assert.ok(article.translation.includes(item.local));
  }
  await assert.rejects(run(execute), /already exists/);
  // Literal public IP avoids DNS; all HTTP and model responses remain mocked.
  process.env['ARTICLE_SOURCE'] = 'https://8.8.8.8/article/';
  process.env['ARTICLE_SLUG'] = 'url-example';
  await run(execute);
  const urlManifest = z
    .object({
      sourceUrl: z.string(),
      media: z.array(
        z.object({ status: z.string(), local: z.string().nullable() }),
      ),
    })
    .parse(
      JSON.parse(await readFile('sources/url-example/manifest.json', 'utf8')),
    );
  assert.equal(urlManifest.sourceUrl, 'https://8.8.8.8/article/');
  assert.equal(
    urlManifest.media.filter((item) => item.status === 'downloaded').length,
    2,
  );
  assert.equal(
    urlManifest.media.filter((item) => item.status === 'external-embed').length,
    1,
  );

  process.env['ARTICLE_SOURCE'] = 'inputs/example.md';
  process.env['ARTICLE_SLUG'] = 'protected-failure';
  await assert.rejects(
    run(async (invocation) => {
      await execute(invocation);
      const filename = path.join(
        invocation.cwd,
        'article-zh-CN/translation.md',
      );
      const translated = await readFile(filename, 'utf8');
      await writeFile(
        filename,
        translated.replace(
          'console.log("English");',
          'console.log("changed");',
        ),
      );
    }),
    /missing code/,
  );
  const diagnosticOriginal = await readFile(
    'translation-diagnostics/original.md',
    'utf8',
  );
  const diagnosticTranslation = await readFile(
    'translation-diagnostics/translation.md',
    'utf8',
  );
  const diagnosticDiff = await readFile(
    'translation-diagnostics/protected-diff.json',
    'utf8',
  );
  assert.match(diagnosticOriginal, /console.log\("English"\)/);
  assert.match(diagnosticTranslation, /console.log\("changed"\)/);
  assert.match(diagnosticDiff, /"change": "missing"/);
  assert.match(diagnosticDiff, /"change": "added"/);
  assert.doesNotMatch(
    diagnosticOriginal + diagnosticTranslation + diagnosticDiff,
    /fixture-only-not-a-credential|provider\.invalid/,
  );
  await assert.rejects(readFile('src/content/articles/protected-failure.json'));
  await assert.rejects(readFile('sources/protected-failure/translation.md'));

  process.env['ARTICLE_SLUG'] = 'after-failure';
  await run(execute);
  await assert.rejects(readFile('translation-diagnostics/protected-diff.json'));

  process.env['ARTICLE_SLUG'] = 'private-failure';
  await assert.rejects(
    run(async (invocation) => {
      await execute(invocation);
      await writeFile(
        path.join(invocation.cwd, 'article-zh-CN/translation.md'),
        '`fixture-only-not-a-credential`',
      );
    }),
    /private provider/,
  );
  await assert.rejects(readFile('translation-diagnostics/translation.md'));
  await assert.rejects(readFile('src/content/articles/private-failure.json'));
});
