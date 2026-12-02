import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

const workflow = await readFile('.github/workflows/publish.yml', 'utf8');
function step(name: string): string {
  const section = workflow.split(`      - name: ${name}\n`)[1];
  assert.ok(section);
  const body = section.split('\n      - ')[0]?.split('        run: |\n')[1];
  assert.ok(body);
  return body.split('\n  pages:')[0] ?? '';
}

test('publication gates reject unreviewed heads, foreign PRs and non-content changes', async (t) => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'publish-gates-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const head = 'a'.repeat(40);
  const base = 'b'.repeat(40);
  const merged = 'c'.repeat(40);
  await writeFile(
    path.join(temp, 'gh'),
    `#!/usr/bin/env node
const args = process.argv.slice(2);
const fs = require('node:fs');
const fixture = JSON.parse(fs.readFileSync(process.env.FIXTURE, 'utf8'));
if (args.includes('PUT')) {
  fs.appendFileSync(process.env.MERGE_CALLS, JSON.stringify(args) + '\\n');
  if (!args.includes('sha=' + fixture.head.sha)) process.exit(1);
  console.log(JSON.stringify({merged: fixture.mergeOk, sha: '${merged}'}));
} else if (args.some(arg => arg.endsWith('/files'))) {
  console.log(JSON.stringify([fixture.files]));
} else if (args.some(arg => arg.endsWith('/git/ref/heads/main'))) {
  console.log(fixture.currentBase);
} else {
  console.log(JSON.stringify(fixture));
}
`,
  );
  await chmod(path.join(temp, 'gh'), 0o755);
  const fixture = {
    state: 'open',
    draft: false,
    base: { ref: 'main', sha: base },
    head: { sha: head, repo: { full_name: 'owner/articles' } },
    files: [
      { status: 'added', filename: 'src/content/articles/example.json' },
      { status: 'added', filename: 'sources/example/original.md' },
      { status: 'added', filename: 'public/media/example/video.mp4' },
    ],
    currentBase: base,
    mergeOk: true,
  };
  const run = async (script: string, data: typeof fixture, expected = head) => {
    await writeFile(path.join(temp, 'fixture.json'), JSON.stringify(data));
    return spawnSync(
      'bash',
      ['--noprofile', '--norc', '-e', '-o', 'pipefail', '-c', script],
      {
        encoding: 'utf8',
        env: {
          ...process.env,
          PATH: `${temp}:${process.env['PATH'] ?? ''}`,
          GH_TOKEN: 'test-token',
          GH_REPO: 'owner/articles',
          PR_NUMBER: '2',
          EXPECTED_HEAD: expected,
          EXPECTED_BASE: base,
          RUNNER_TEMP: temp,
          FIXTURE: path.join(temp, 'fixture.json'),
          MERGE_CALLS: path.join(temp, 'merge-calls'),
          GITHUB_OUTPUT: path.join(temp, 'outputs'),
          GITHUB_STEP_SUMMARY: path.join(temp, 'summary'),
        },
      },
    );
  };
  const inspect = step('Verify same-repository content-only PR');
  const ok = await run(inspect, fixture);
  assert.equal(ok.status, 0, ok.stderr);
  for (const invalid of [
    { ...fixture, state: 'closed' },
    { ...fixture, draft: true },
    { ...fixture, base: { ...fixture.base, ref: 'other' } },
    {
      ...fixture,
      head: { ...fixture.head, repo: { full_name: 'other/repo' } },
    },
    {
      ...fixture,
      files: [{ status: 'added', filename: '.github/workflows/deploy.yml' }],
    },
    {
      ...fixture,
      files: [{ status: 'modified', filename: 'sources/example/original.md' }],
    },
    { ...fixture, files: [] },
  ]) {
    assert.notEqual((await run(inspect, invalid)).status, 0);
  }
  assert.notEqual((await run(inspect, fixture, 'd'.repeat(40))).status, 0);
  const merge = step('Merge the validated head');
  assert.notEqual(
    (await run(merge, { ...fixture, currentBase: 'd'.repeat(40) })).status,
    0,
  );
  await assert.rejects(readFile(path.join(temp, 'merge-calls')), /ENOENT/);
  assert.notEqual((await run(merge, { ...fixture, mergeOk: false })).status, 0);
  assert.equal((await run(merge, fixture)).status, 0);
  assert.match(
    await readFile(path.join(temp, 'outputs'), 'utf8'),
    new RegExp(`sha=${merged}`),
  );
  assert.match(
    await readFile(path.join(temp, 'merge-calls'), 'utf8'),
    new RegExp(`sha=${head}`),
  );
  assert.ok(
    workflow.indexOf('run: npm run validate') <
      workflow.indexOf('name: Merge the validated head'),
  );
  assert.match(
    workflow,
    /needs: merge\n\s+uses: \.\/\.github\/workflows\/deploy.yml/,
  );
  assert.match(workflow, /ref: \$\{\{ needs.merge.outputs.sha \}\}/);
});
