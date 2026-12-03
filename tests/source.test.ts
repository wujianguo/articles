import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { loadSource } from '../scripts/source';

test('Markdown and TXT titles prefer YAML frontmatter, then H1, then the placeholder', async (t) => {
  const folder = await mkdtemp(path.join('inputs', 'source-title-test-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const title = 'How the Claude Code team does code review';
  const cases = [
    {
      name: 'frontmatter-only regression',
      raw: `---\ntitle: "${title}"\nauthor: Addy Osmani\n---\n\nBody without H1.\n`,
      expected: title,
    },
    {
      name: 'frontmatter overrides H1',
      raw: '---\ntitle: "  Frontmatter title  "\n---\n\n# Body title\n',
      expected: 'Frontmatter title',
    },
    {
      name: 'YAML quoting and comments',
      raw: '---\ntitle: "Review: \\"quoted\\" code" # metadata\n---\n\nBody.\n',
      expected: 'Review: "quoted" code',
    },
    {
      name: 'folded YAML title',
      raw: '---\ntitle: >-\n  Code review\n  with Claude\n---\n\nBody.\n',
      expected: 'Code review with Claude',
    },
    ...[
      '',
      'title: null\n',
      'title: 42\n',
      'title: [a, b]\n',
      'title: "   "\n',
      'title: [invalid\n',
    ].map((metadata) => ({
      name: `unusable title: ${metadata}`,
      raw: `---\n# Metadata comment is not an H1\n${metadata}---\n\n# Body title\n`,
      expected: 'Body title',
    })),
    {
      name: 'H1 without frontmatter',
      raw: '# Existing H1\n\nBody.\n',
      expected: 'Existing H1',
    },
    {
      name: 'neither title nor H1',
      raw: 'Body without a title.\n',
      expected: 'Untitled article',
    },
    {
      name: 'frontmatter comment without a title or H1',
      raw: '---\n# Metadata comment\nauthor: Example\n---\n\nBody.\n',
      expected: 'Untitled article',
    },
    {
      name: 'later YAML code is not frontmatter',
      raw: 'Body.\n\n```yaml\ntitle: Example\n```\n',
      expected: 'Untitled article',
    },
  ];
  for (const extension of ['md', 'txt']) {
    for (const [index, fixture] of cases.entries()) {
      const filename = path.join(folder, `${index}.${extension}`);
      await writeFile(filename, fixture.raw);
      const source = await loadSource(filename, 'https://example.com/article');
      assert.equal(
        source.title,
        fixture.expected,
        `${extension}: ${fixture.name}`,
      );
      assert.equal(source.raw, fixture.raw);
      assert.equal(source.markdown, fixture.raw);
      assert.equal(source.sourceUrl, 'https://example.com/article');
    }
  }
});
