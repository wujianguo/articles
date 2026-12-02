import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

for (const media of ['absent', 'empty', 'ignored', 'generated']) {
  test(`review PR commits article and sources with ${media} media`, async (t) => {
    const workflow = await readFile('.github/workflows/translate.yml', 'utf8');
    const selection =
      / {6}- name: Select review PR paths\n([\s\S]*?)(?= {6}- name:)/.exec(
        workflow,
      )?.[1];
    assert.ok(selection);
    assert.match(selection, /id: review-paths\n/);
    assert.match(selection, /shell: bash\n/);
    const script = selection.split('        run: |\n')[1];
    assert.ok(script);
    assert.match(
      workflow,
      /add-paths: \$\{\{ steps\.review-paths\.outputs\.paths \}\}/,
    );
    assert.match(workflow, /branch: translation\/\$\{\{ github\.run_id \}\}/);
    assert.ok(
      workflow.indexOf('run: npm run validate') <
        workflow.indexOf('name: Select review PR paths'),
    );

    const temp = await mkdtemp(path.join(os.tmpdir(), 'review-pr-'));
    t.after(() => rm(temp, { recursive: true, force: true }));
    const repo = path.join(temp, 'repo');
    await mkdir(repo);
    const git = (...args: string[]) =>
      execFileSync('git', args, {
        cwd: repo,
        encoding: 'utf8',
        env: {
          ...process.env,
          GIT_CONFIG_GLOBAL: '/dev/null',
          GIT_CONFIG_NOSYSTEM: '1',
        },
      }).trim();
    const write = async (file: string, content = 'fixture') => {
      await mkdir(path.dirname(path.join(repo, file)), { recursive: true });
      await writeFile(path.join(repo, file), content);
    };
    git('init', '--quiet', '--initial-branch=main');
    git('config', 'user.name', 'Fixture');
    git('config', 'user.email', 'fixture@example.invalid');
    await write('.gitignore', '*.ignored\n');
    await write('public/favicon.ico');
    if (media === 'generated') await write('public/media/existing.png');
    git('add', '.');
    git('commit', '--quiet', '-m', 'Baseline');

    const expected = [
      'sources/example/original.md',
      'sources/example/translation.md',
      'src/content/articles/example.json',
    ];
    for (const file of expected) await write(file);
    await write('public/favicon.ico', 'unrelated modification');
    await write('public/unrelated.txt');
    if (media !== 'absent')
      await mkdir(path.join(repo, 'public/media'), { recursive: true });
    if (media === 'ignored') await write('public/media/cache.ignored');
    if (media === 'generated') {
      for (const file of [
        'public/media/example/image with spaces.png',
        'public/media/example/video.mp4',
      ]) {
        await write(file);
        expected.push(file);
      }
    }
    if (media === 'absent') {
      const oldAdd = spawnSync(
        'git',
        ['add', '--', 'src/content/articles/', 'sources/', 'public/media/'],
        { cwd: repo, encoding: 'utf8' },
      );
      assert.notEqual(oldAdd.status, 0);
      assert.match(
        oldAdd.stderr,
        /pathspec 'public\/media\/' did not match any files/,
      );
    }

    const output = path.join(temp, 'output');
    execFileSync(
      'bash',
      ['--noprofile', '--norc', '-e', '-o', 'pipefail', '-c', script],
      {
        cwd: repo,
        env: { ...process.env, GITHUB_OUTPUT: output },
      },
    );
    const pathsOutput = /^paths<<EOF\n([\s\S]+)\nEOF\n$/.exec(
      await readFile(output, 'utf8'),
    )?.[1];
    assert.ok(pathsOutput);
    const paths = pathsOutput.split('\n');
    assert.deepEqual(paths, [
      'src/content/articles/',
      'sources/',
      ...(media === 'generated' ? ['public/media/'] : []),
    ]);
    git('switch', '--quiet', '-c', 'translation/123');
    // Match create-pull-request's staging command, then inspect the actual commit.
    git('add', '--', ...paths);
    assert.deepEqual(
      git('diff', '--cached', '--name-only').split('\n'),
      expected.sort(),
    );
    git('commit', '--quiet', '-m', 'Prepare translation for review');
    assert.deepEqual(
      git('diff', '--name-only', 'main..translation/123').split('\n'),
      expected.sort(),
    );
    assert.equal(git('rev-list', '--count', 'main..translation/123'), '1');
    assert.match(git('status', '--short'), /public\/favicon\.ico/);
    assert.match(git('status', '--short'), /public\/unrelated\.txt/);
  });
}
