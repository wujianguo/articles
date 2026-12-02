import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  assertProtectedContent,
  protectedDifferences,
  protectedNodes,
  ProtectedContentError,
} from '../scripts/markdown';
import { redactPrivateValues } from '../scripts/privacy';

test('Node.js 22 reproduction: Chinese word order can swap code without changing either value', () => {
  const original =
    'This release adds `require()` support for synchronous ESM graphs under the flag `--experimental-require-module`.';
  const translation =
    '本次发布在 `--experimental-require-module` 标志下，新增了通过 `require()` 加载同步 ESM 模块图的支持。';
  assert.notDeepEqual(
    protectedNodes(original).map((node) => node.value),
    protectedNodes(translation).map((node) => node.value),
  );
  assertProtectedContent(original, translation);
  assert.throws(
    () =>
      assertProtectedContent(
        original,
        translation.replace('`require()`', 'require()'),
      ),
    /missing inlineCode.*require\(\)/,
  );
  assert.throws(
    () =>
      assertProtectedContent(
        original,
        translation.replace('require()', 'import()'),
      ),
    /added inlineCode.*import\(\)/,
  );
});

test('prose, image descriptions and equivalent Markdown syntax do not change protected content', () => {
  const original =
    '[Read](https://example.com/a "English title") and ![English](image.png "Caption"). Use `require()` and ``a`b``.\n\n```js meta\nconst x = 1;\n```';
  const translation =
    '[阅读][翻译]和![中文][图片]。使用 ``require()`` 和 ```a`b```。\n\n~~~js meta\nconst x = 1;\n~~~\n\n[翻译]: https://example.com/a "中文标题"\n[图片]: image.png "说明"';
  assertProtectedContent(original, translation);
  assertProtectedContent(translation, original);
  assertProtectedContent(
    '<https://example.com/a>',
    '[网址](https://example.com/a)。',
  );
  assertProtectedContent(
    '[Read][REF]\n\n[ref]: https://example.com/a',
    '[阅读][换名]\n\n[换名]: https://example.com/a',
  );
});

test('hrefs resolve at every use; duplicates, missing references and changed targets remain protected', () => {
  const source = '[One][a] [Two][a]\n\n[a]: https://example.com/old';
  assertProtectedContent(
    source,
    '[一](https://example.com/old) [二](https://example.com/old)',
  );
  for (const translation of [
    '[一](https://example.com/old)',
    '[一](https://example.com/old) [二](https://example.com/new)',
    '[一][missing] [二](https://example.com/old)',
  ])
    assert.throws(
      () => assertProtectedContent(source, translation),
      /missing link/,
    );
  assert.throws(
    () => assertProtectedContent('`x` `x`', '`x`'),
    /missing inlineCode/,
  );
  assert.throws(
    () => assertProtectedContent('`x`', '`x` `x`'),
    /added inlineCode/,
  );
  assert.throws(
    () => assertProtectedContent('plain x', '`x`'),
    /added inlineCode/,
  );
  assert.throws(
    () =>
      assertProtectedContent(
        '[unused]: https://example.com/a',
        '[unused]: https://example.com/b',
      ),
    /missing definition/,
  );
});

test('code contents, language, metadata, media targets and raw HTML are not relaxed', () => {
  const original =
    '```js highlight=1\nconst x = 1;\n```\n\n![Alt](a.png)\n\n<video src="a.mp4" poster="a.png"><source src="b.mp4"></video>';
  for (const token of [
    'const x = 1;',
    'js',
    'highlight=1',
    'a.png',
    'a.mp4',
    'b.mp4',
  ]) {
    assert.throws(
      () =>
        assertProtectedContent(original, original.replace(token, 'changed')),
      ProtectedContentError,
    );
  }
  assert.throws(() => assertProtectedContent('`a b`', '`a  b`'), /inlineCode/);
  assert.throws(
    () =>
      assertProtectedContent('![Alt][img]\n\n[img]: a.png', '![中文](b.png)'),
    /missing image/,
  );
});

test('Chinese punctuation swallowed into a bare URL is a real href change', () => {
  const original = '<https://example.com/a>';
  assertProtectedContent(original, '<https://example.com/a>。后续内容');
  assert.throws(
    () => assertProtectedContent(original, 'https://example.com/a。后续内容'),
    /added link/,
  );
});

test('diagnostics identify node kind, side, line and exact changes without cascading mismatches', () => {
  const original =
    'Intro\n\n`keep()` [Read](https://example.com/old)\n\n`removed()`';
  const translation =
    '前言\n\n`keep()` [阅读](https://example.com/new)\n\n`added()`';
  const differences = protectedDifferences(original, translation);
  assert.equal(differences.length, 4);
  assert.deepEqual(
    differences.map(({ change, node }) => [change, node.kind, node.line]),
    [
      ['missing', 'link', 3],
      ['missing', 'inlineCode', 5],
      ['added', 'link', 3],
      ['added', 'inlineCode', 5],
    ],
  );
  assert.throws(
    () => assertProtectedContent(original, translation),
    (error) => {
      assert.ok(error instanceof ProtectedContentError);
      assert.match(
        error.message,
        /missing link \(original:3\): "https:\/\/example.com\/old"/,
      );
      assert.match(
        error.message,
        /added inlineCode \(translation:5\): "added\(\)"/,
      );
      assert.doesNotMatch(error.message, /keep\(\)/);
      return true;
    },
  );
});

test('diagnostic messages redact runtime private values and escape multiline content', (t) => {
  const previous = { ...process.env };
  t.after(() => {
    process.env = previous;
  });
  process.env['CODEX_PROVIDER_API_KEY'] = 'fixture-key';
  process.env['CODEX_PROVIDER_BASE_URL'] = 'https://provider.invalid/v1';
  process.env['GITHUB_TOKEN'] = 'fixture-token';
  const error = new ProtectedContentError([
    {
      change: 'added',
      node: {
        kind: 'code',
        value: 'fixture-key\nhttps://provider.invalid/v1\nfixture-token',
        lang: 'fixture-key',
        meta: 'fixture-token',
        line: 1,
      },
    },
  ]);
  assert.doesNotMatch(
    error.message,
    /fixture-key|provider\.invalid|fixture-token/,
  );
  assert.match(error.message, /REDACTED/);
  assert.equal(error.message.split('\n').length, 2);
  assert.equal(
    redactPrivateValues('public https://example.com'),
    'public https://example.com',
  );
});
