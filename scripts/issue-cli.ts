import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import { InputError } from './errors';
import { implementIssue } from './issue-implement';
import {
  GuidedError,
  genericFailureComment,
  notePullRequest,
  readIssue,
  redactText,
  reportImplementation,
  runTriage,
} from './issues';

async function writeGithubOutput(pairs: Record<string, string>): Promise<void> {
  const file = process.env['GITHUB_OUTPUT'];
  if (!file) return;
  let text = '';
  for (const [name, value] of Object.entries(pairs)) {
    if (!/^[a-z0-9_]+$/i.test(name))
      throw new InputError('Invalid Actions output name.');
    if (value.includes('\0') || value.includes(`END_${name}`))
      throw new InputError('Refusing an unsafe Actions output value.');
    text += `${name}<<END_${name}\n${value}\nEND_${name}\n`;
  }
  await appendFile(file, text);
}

async function implementCommand(): Promise<void> {
  const issue = readIssue(process.env);
  try {
    const result = await implementIssue(issue, process.cwd());
    if (result.status === 'stopped') {
      await mkdir('implement-result', { recursive: true });
      await writeFile(
        'implement-result/comment.txt',
        `${redactText(result.comment)}\n`,
      );
      await writeGithubOutput({ stopped: 'true' });
      console.log(`Implementation stopped for issue ${issue.number}.`);
      return;
    }
    await writeGithubOutput({
      stopped: 'false',
      commit_message: result.commitMessage,
      pr_title: result.prTitle,
      paths: result.files.join('\n'),
    });
    console.log(
      `Applied ${result.files.length} files for issue ${issue.number}.`,
    );
  } catch (error: unknown) {
    await mkdir('implement-result', { recursive: true });
    const comment =
      error instanceof GuidedError ? error.comment : genericFailureComment();
    await writeFile('implement-result/comment.txt', `${redactText(comment)}\n`);
    const message =
      error instanceof InputError && redactText(error.message) === error.message
        ? error.message
        : 'Implementation failed. Raw diagnostics are withheld.';
    console.error(message);
    process.exitCode = 1;
  }
}

const command = process.argv[2];
try {
  if (command === 'triage') await runTriage(process.env);
  else if (command === 'implement') await implementCommand();
  else if (command === 'report') await reportImplementation(process.env);
  else if (command === 'note-pr') await notePullRequest(process.env);
  else
    throw new InputError('Usage: issue-cli.ts triage|implement|report|note-pr');
} catch (error: unknown) {
  console.error(
    error instanceof InputError
      ? error.message
      : 'Issue automation failed. Raw diagnostics are withheld.',
  );
  process.exitCode = 1;
}
