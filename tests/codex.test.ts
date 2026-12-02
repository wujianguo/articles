import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import type { SpawnSyncReturns } from 'node:child_process';
import { access, mkdir, readFile, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { providerConfig, translateWithCodex } from '../scripts/codex';
import type { CodexInvocation } from '../scripts/codex';
import { assertProtectedContent } from '../scripts/markdown';

test('provider requires both names, validates URL without leaking it, and defaults to gpt-6-sol', () => {
  assert.throws(
    () => providerConfig({}),
    /CODEX_PROVIDER_API_KEY, CODEX_PROVIDER_BASE_URL/,
  );
  assert.throws(
    () => providerConfig({ CODEX_PROVIDER_API_KEY: 'fixture' }),
    /CODEX_PROVIDER_BASE_URL/,
  );
  const fixture = {
    CODEX_PROVIDER_API_KEY: 'fixture-key',
    CODEX_PROVIDER_BASE_URL: 'https://provider.invalid/v1',
  };
  assert.equal(providerConfig(fixture).model, 'gpt-6-sol');
  assert.equal(
    providerConfig({ ...fixture, TRANSLATION_MODEL: 'chosen-model' }).model,
    'chosen-model',
  );
  assert.throws(
    () => providerConfig({ ...fixture, CODEX_PROVIDER_BASE_URL: 'not-a-url' }),
    /must be an HTTPS/,
  );
});

test('workflow installs Codex and fails before checkout, source fetching or PR creation when configuration is missing', async () => {
  const workflow = await readFile('.github/workflows/translate.yml', 'utf8');
  const gate = /node --input-type=module <<'NODE'\n([\s\S]*?)\n\s+NODE/.exec(
    workflow,
  )?.[1];
  assert.ok(gate);
  const configurations: NodeJS.ProcessEnv[] = [
    {},
    { CODEX_PROVIDER_API_KEY: 'fixture' },
    { CODEX_PROVIDER_BASE_URL: 'https://provider.invalid/v1' },
  ];
  for (const env of configurations) {
    const result: SpawnSyncReturns<string> = spawnSync(
      process.execPath,
      ['--input-type=module', '-e', gate],
      { env, encoding: 'utf8' },
    );
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Missing GitHub Actions configuration/);
    if (!env['CODEX_PROVIDER_API_KEY'])
      assert.match(result.stderr, /CODEX_PROVIDER_API_KEY/);
    if (!env['CODEX_PROVIDER_BASE_URL'])
      assert.match(result.stderr, /CODEX_PROVIDER_BASE_URL/);
    assert.ok(!result.stderr.includes('provider.invalid'));
  }
  assert.equal(
    spawnSync(process.execPath, ['--input-type=module', '-e', gate], {
      env: {
        CODEX_PROVIDER_API_KEY: 'fixture',
        CODEX_PROVIDER_BASE_URL: 'https://provider.invalid/v1',
      },
    }).status,
    0,
  );
  assert.ok(
    workflow.indexOf('Check required Codex') <
      workflow.indexOf('actions/checkout'),
  );
  assert.match(workflow, /npm install --global @openai\/codex bun/);
  assert.match(
    workflow,
    /npm ci --prefix \.agents\/skills\/baoyu-translate\/scripts/,
  );
  assert.match(workflow, /npm run translate:codex/);
  assert.match(workflow, /vars.TRANSLATION_MODEL \|\| 'gpt-6-sol'/);
  assert.match(workflow, /secrets.CODEX_PROVIDER_BASE_URL/);
  assert.match(
    workflow,
    /if: failure\(\) && hashFiles\('translation-diagnostics\/protected-diff.json'\)/,
  );
  assert.match(workflow, /uses: actions\/upload-artifact@v7/);
  assert.match(workflow, /retention-days: 7/);
  assert.doesNotMatch(workflow, /OPENAI_API_KEY|gpt-4\.1-mini|auto-merge/);
  const cli = await readFile('scripts/cli.ts', 'utf8');
  const runner = await readFile('scripts/translate.ts', 'utf8');
  const codex = await readFile('scripts/codex.ts', 'utf8');
  assert.match(cli, /await run\(/);
  assert.match(runner, /translateWithCodex\(original/);
  assert.match(codex, /spawn\('codex'/);
  assert.doesNotMatch(
    cli + runner + codex,
    /chat\/completions|gpt-4\.1-mini|OPENAI_API_KEY/,
  );
  await assert.rejects(access('scripts/model.ts'));
  for (const file of [
    'SKILL.md',
    'scripts/main.ts',
    'scripts/chunk.ts',
    'references/glossary-en-zh.md',
    'references/workflow-mechanics.md',
    'references/subagent-prompt-template.md',
  ])
    await access(path.join('.agents/skills/baoyu-translate', file));
});

test('protected content validation rejects altered or missing code, links and media', () => {
  const source =
    '# Title\n\n[Text](https://example.com)\n\n![English](image.png)\n\n```ts\nconst x = 1;\n```\n\n`code()`\n\n<video src="clip.mp4"></video>\n';
  assertProtectedContent(
    source,
    source.replace('Title', '标题').replace('[Text]', '[文字]'),
  );
  for (const token of [
    'https://example.com',
    'image.png',
    'const x = 1;',
    'code()',
    'clip.mp4',
  ])
    assert.throws(
      () => assertProtectedContent(source, source.replace(token, 'changed')),
      /protected/,
    );
});

test('Codex runner loads real skill, uses private runtime config, validates artifacts and cleans up', async (t) => {
  const previous = { ...process.env };
  t.after(() => {
    process.env = previous;
  });
  process.env['CODEX_PROVIDER_API_KEY'] = 'fixture-private-key';
  process.env['CODEX_PROVIDER_BASE_URL'] = 'https://provider.invalid/v1';
  delete process.env['TRANSLATION_MODEL'];
  process.env['GITHUB_TOKEN'] = 'fixture-github-token';
  let workspace = '';
  const produce = async (invocation: CodexInvocation) => {
    workspace = invocation.cwd;
    assert.deepEqual(invocation.args, [
      'exec',
      '--skip-git-repo-check',
      '--ephemeral',
      '--sandbox',
      'workspace-write',
      '-',
    ]);
    assert.equal(invocation.env['GITHUB_TOKEN'], undefined);
    assert.equal(
      invocation.env['CODEX_PROVIDER_API_KEY'],
      'fixture-private-key',
    );
    assert.match(invocation.prompt, /Use \$baoyu-translate/);
    assert.match(invocation.prompt, /protected-content.json/);
    assert.match(invocation.prompt, /occurrence count/);
    await access(path.join(workspace, 'protected-content.json'));
    const home = invocation.env['CODEX_HOME'];
    assert.ok(home);
    const config = await readFile(path.join(home, 'config.toml'), 'utf8');
    assert.match(config, /model = "gpt-6-sol"/);
    assert.match(config, /wire_api = "responses"/);
    assert.match(config, /env_key = "CODEX_PROVIDER_API_KEY"/);
    assert.ok(!config.includes('fixture-private-key'));
    assert.match(
      await readFile(
        path.join(workspace, '.agents/skills/baoyu-translate/SKILL.md'),
        'utf8',
      ),
      /version: 1.117.3/,
    );
    assert.match(
      await readFile(
        path.join(workspace, '.baoyu-skills/baoyu-translate/EXTEND.md'),
        'utf8',
      ),
      /audience: technical/,
    );
    const output = path.join(workspace, 'article-zh-CN');
    await mkdir(path.join(output, 'chunks'), { recursive: true });
    await writeFile(path.join(output, 'translation.md'), '# 中文');
    await writeFile(path.join(output, '01-analysis.md'), 'Fixture analysis');
    await writeFile(path.join(output, '02-prompt.md'), 'Fixture prompt');
    await writeFile(path.join(output, 'metadata.json'), '{"title":"中文"}');
    await writeFile(path.join(output, 'chunks/chunk-01.md'), '# English');
  };
  const result = await translateWithCodex('# English', 'English', produce);
  assert.equal(result.translation, '# 中文');
  assert.equal(result.chunks.length, 1);
  await assert.rejects(access(workspace));
  await assert.rejects(
    translateWithCodex('fixture-private-key', 'English', produce),
    /input contains private/,
  );
  await assert.rejects(
    translateWithCodex('# English', 'English', async (invocation) => {
      await produce(invocation);
      await writeFile(
        path.join(invocation.cwd, 'article-zh-CN/translation.md'),
        'fixture-private-key',
      );
    }),
    /private provider/,
  );
  await assert.rejects(access(workspace));
  await assert.rejects(
    translateWithCodex('# English', 'English', async (invocation) => {
      workspace = invocation.cwd;
      await mkdir(path.join(workspace, 'article-zh-CN'));
      await symlink(
        path.join(workspace, 'article.md'),
        path.join(workspace, 'article-zh-CN/translation.md'),
      );
    }),
    /regular file/,
  );
  await assert.rejects(access(workspace));
  await assert.rejects(
    translateWithCodex('# English', 'English', async (invocation) => {
      workspace = invocation.cwd;
      throw new Error('Fixture process failure');
    }),
    /Fixture process failure/,
  );
  await assert.rejects(access(workspace));
});
