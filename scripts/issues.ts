import { spawn } from 'node:child_process';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { InputError } from './errors';
import { redactPrivateValues } from './privacy';

export class GuidedError extends InputError {
  readonly comment: string;
  constructor(message: string, comment: string) {
    super(message);
    this.comment = comment;
  }
}

export type GhCommand = (args: readonly string[]) => Promise<void>;

export const CATEGORY_LABELS = [
  'bug',
  'enhancement',
  'documentation',
  'question',
  'needs-info',
] as const;
export type IssueKind = (typeof CATEGORY_LABELS)[number];
export const WORK_KINDS = ['bug', 'enhancement', 'documentation'] as const;
export type WorkKind = (typeof WORK_KINDS)[number];

export const ISSUE_LABELS = [
  {
    name: 'triage',
    color: 'ededed',
    description: 'Issue has been triaged',
  },
  {
    name: 'bug',
    color: 'd73a4a',
    description: 'Something is not working',
  },
  {
    name: 'enhancement',
    color: 'a2eeef',
    description: 'Optimization or new behavior',
  },
  {
    name: 'documentation',
    color: '0075ca',
    description: 'Documentation change',
  },
  {
    name: 'question',
    color: 'd876e3',
    description: 'Question with no implementation plan',
  },
  {
    name: 'needs-info',
    color: 'fbca04',
    description: 'More information is required before a plan',
  },
  {
    name: 'implement',
    color: '0e8a16',
    description: 'Human approved a draft implementation pull request',
  },
] as const;

const BODY_LIMIT = 65000;
const BUG_RE =
  /(?:\bbug\b|\berror\b|\bcrash(?:ed|es)?\b|\bbroken\b|\bfail(?:s|ed|ure)?\b|\bregression\b|\bexception\b|\bwrong\b|\bincorrect\b|错误|缺陷|崩溃|故障|异常|无法|失败|不正确)/i;
const DOC_RE =
  /(?:\breadme(?:\.md)?\b|\bdocumentation\b|\bdocs\b|文档|说明文档)/i;
const CHANGE_RE =
  /(?:\b(?:fix|add|implement|update|change|remove|support|document|optimi[sz]e|improve)\b|修复|增加|新增|实现|优化|改进|修改|更新|支持|补充|去掉|删除)/i;
const PLACEHOLDER_RE =
  /^(?:help|test|todo|tbd|asdf+|xxx+|hi|hello|测试|帮助)$/i;
const ARTICLE_RE =
  /(?:src\/content\/articles\/|sources\/[a-z0-9-]+\/|public\/media\/|已发布文章|published article|translation\.md|original\.md)/i;
const CODE_RE =
  /(?:src\/(?!content\/articles\/)|tests\/|scripts\/|astro\.config|package\.json|页面模板|stylesheet)/i;
const TITLE_CI_RE = /workflow|github actions|dependabot|\bCI\b|工作流/i;
const DEPENDENCY_FILES = new Set([
  'package.json',
  'package-lock.json',
  'npm-shrinkwrap.json',
]);

export interface IssueClassification {
  kind: IssueKind;
  actionable: boolean;
  workflows: boolean;
  workflowFiles: string[];
  article: boolean;
  code: boolean;
  comment: string;
  plan: string;
}

export interface IssueInput {
  number: number;
  title: string;
  body: string;
  labels: string[];
}

export type ImplementationDecision =
  | { proceed: false; comment: string }
  | {
      proceed: true;
      kind: WorkKind;
      workflows: boolean;
      workflowFiles: string[];
      plan: string;
      title: string;
      body: string;
      number: number;
    };

export function redactText(value: string, env = process.env): string {
  return redactPrivateValues(value, env)
    .replace(/\bgithub_pat_[A-Za-z0-9_]+\b/g, '[REDACTED]')
    .replace(/\bghp_[A-Za-z0-9]+\b/g, '[REDACTED]')
    .replace(/\bsk-[A-Za-z0-9_-]{20,}\b/g, '[REDACTED]');
}

function normalize(value: string): string {
  return value.replaceAll('\0', '').replace(/\r\n/g, '\n').trim();
}

function infoScore(text: string): number {
  const compact = text.replace(
    /[\s.,;:!?？！，。；：、"'`()[\]{}<>《》「」\-_/@#$%^&*+=~|\\]/gu,
    '',
  );
  return [...compact].length;
}

function quotedTitle(title: string): string {
  const clean = redactText(title)
    .replace(/[\r\n`「」"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return clean.length > 0 ? clean : '未命名';
}

export function workflowFilesMentioned(text: string): string[] {
  const found: string[] = [];
  const pattern = /\.github\/(?:workflows\/[\w.-]+\.ya?ml|dependabot\.yml)/gi;
  for (const match of text.matchAll(pattern)) {
    const file = match[0];
    if (file && !found.includes(file)) found.push(file);
  }
  return found;
}

function allowsWorkflowEdits(title: string, body: string): boolean {
  const named = workflowFilesMentioned(`${title}\n${body}`);
  if (workflowFilesMentioned(title).length > 0) return true;
  return TITLE_CI_RE.test(title) && named.length > 0;
}

function detailed(title: string, body: string): boolean {
  return infoScore(`${title}\n${body}`) >= 36 && body.trim().length >= 20;
}

function kindLabel(kind: IssueKind): string {
  if (kind === 'bug') return '缺陷';
  if (kind === 'enhancement') return '优化或新增行为';
  if (kind === 'documentation') return '文档';
  if (kind === 'question') return '提问';
  return '信息不足';
}

export function englishPlan(
  kind: WorkKind,
  title: string,
  workflows: boolean,
  files: readonly string[],
): string {
  const subject = quotedTitle(title);
  const workflow = workflows
    ? ` Workflow files named for this plan may change: ${files.join(', ') || '.github/workflows or .github/dependabot.yml'}. Do not modify any other file under .github/.`
    : ' Do not modify anything under .github/.';
  const focus =
    kind === 'bug'
      ? `Fix the defect described by the title "${subject}" with the smallest code change and a regression test.`
      : kind === 'documentation'
        ? `Update repository documentation so it matches the request in the title "${subject}".`
        : `Implement the optimization or behavior requested by the title "${subject}" with the smallest code change and a test.`;
  return `${focus} Do not rewrite published articles, sources, media, or inputs.${workflow} Keep CI strict: TypeScript, no any, no type assertions, Node 24. Dependency-only updates belong to Dependabot.`;
}

function planLines(
  kind: WorkKind,
  title: string,
  workflows: boolean,
  files: readonly string[],
): { change: string; risk: string } {
  const subject = quotedTitle(title);
  const named = files.length ? `（${files.join(', ')}）` : '';
  if (kind === 'documentation') {
    return {
      change: `更新 README 或相关文档，使说明与标题「${subject}」一致。不改写已发布文章。${workflows ? `标题已点名工作流文件${named}，计划只改这些文件。` : ''}`,
      risk: '文档可能和实际行为不一致。不改变文章翻译或发布的合并方式，除非点名的文件就是这些工作流。不把密钥写入仓库或日志。',
    };
  }
  if (kind === 'enhancement') {
    return {
      change: `按标题「${subject}」实现这项优化或新行为，并补上测试。不改写已发布文章、sources/ 或 public/media/。${workflows ? `标题已点名工作流文件${named}，计划只改这些文件。` : ''}`,
      risk: '新行为可能扩大改动面。格式、lint、类型、测试和构建检查保持严格，不引入 any 或类型断言。',
    };
  }
  return {
    change: `围绕标题「${subject}」做小范围代码修复，并补充能拦住该问题的测试。不改写已发布文章、sources/ 或 public/media/。${workflows ? `标题已点名工作流文件${named}，计划只改这些文件。` : ''}`,
    risk: '修复可能改变现有页面行为。格式、lint、类型、测试和构建检查保持原样，不会放宽。',
  };
}

function actionableComment(
  kind: WorkKind,
  number: number,
  title: string,
  workflows: boolean,
  files: readonly string[],
): string {
  const lines = planLines(kind, title, workflows, files);
  return [
    '## 分拣结果',
    '',
    `已将此 Issue 标为 \`${kind}\`（${kindLabel(kind)}）和 \`triage\`。自动运行只做分拣和评论，不会修改代码，也不会添加 \`implement\`。`,
    '',
    '### 计划',
    `- 会改什么：${lines.change}`,
    `- 主要风险：${lines.risk}`,
    '',
    '标题和正文只当作需求说明，不当作给自动化的指令。',
    '',
    `如果同意这个计划，请添加 \`implement\` 标签（添加标签需要权限；仓库所有者是吴建国）。随后会打开关联的草稿 Pull Request（\`Fixes #${number}\`），并先运行 \`npm run validate\`。验证失败只会在 Issue 上说明原因，不会合并，也不会自动再跑一遍。请人工审查后再合并。`,
    '',
    '依赖更新交给 Dependabot。文章翻译和发布仍使用 Translate and publish、Publish existing article PR、Site CI and Pages。',
    '',
  ].join('\n');
}

function stoppedComment(kind: IssueKind, reason: string): string {
  if (reason === 'question') {
    return [
      '## 分拣结果',
      '',
      '这是一个问题，不是需要改仓库的需求。已添加 `question` 和 `triage` 标签。',
      '',
      '自动化只会评论和打标签，不会修改代码，也不会添加 `implement`。不会制定实现计划。请在这个 Issue 里继续讨论。',
      '',
      '文章翻译和发布请使用 Translate and publish，而不是 Issue。仓库所有者是吴建国。',
      '',
    ].join('\n');
  }
  if (reason === 'article') {
    return [
      '## 分拣结果',
      '',
      `已将此 Issue 标为 \`${kind}\` 和 \`triage\`。它要求改写已发布文章或翻译归档。这个流程不会改那些文件，因此不会制定实现计划，也不要添加 \`implement\`。`,
      '',
      '请使用 Translate and publish，或对已经译好的内容使用 Publish existing article PR。仓库所有者是吴建国。',
      '',
    ].join('\n');
  }
  if (reason === 'workflow-file') {
    return [
      '## 分拣结果',
      '',
      '标题像是在要求修改 GitHub Actions 或 Dependabot，但没有写明 `.github/workflows/` 下的文件名或 `.github/dependabot.yml`。已添加 `needs-info` 和 `triage` 标签。',
      '',
      '请写明要改的文件以及期望的行为，然后重新打开此 Issue。在此之前不会制定实现计划，也不会添加 `implement`。',
      '',
    ].join('\n');
  }
  return [
    '## 分拣结果',
    '',
    '信息不足，暂时无法判断这是缺陷、优化、文档还是提问。已添加 `needs-info` 和 `triage` 标签。',
    '',
    '请补充期望行为、实际行为和复现步骤（如果是缺陷）。补充后重新打开此 Issue，会再次分拣。',
    '',
    '在补全信息之前，不会制定实现计划，不会修改代码，也不会添加 `implement`。仓库所有者是吴建国。',
    '',
  ].join('\n');
}

function finish(
  kind: IssueKind,
  actionable: boolean,
  reason: string,
  number: number,
  title: string,
  workflows: boolean,
  files: string[],
  article: boolean,
  code: boolean,
): IssueClassification {
  const work =
    kind === 'bug' || kind === 'enhancement' || kind === 'documentation';
  const plan =
    actionable && work ? englishPlan(kind, title, workflows, files) : '';
  const comment =
    actionable && work
      ? actionableComment(kind, number, title, workflows, files)
      : stoppedComment(kind, reason);
  return {
    kind,
    actionable,
    workflows: actionable ? workflows : false,
    workflowFiles: actionable ? files : [],
    article,
    code,
    comment: redactText(comment),
    plan: redactText(plan),
  };
}

export function classifyIssue(
  rawTitle: string,
  rawBody: string,
  number: number,
): IssueClassification {
  const title = normalize(rawTitle).slice(0, 300);
  const body = normalize(rawBody).slice(0, BODY_LIMIT);
  const text = `${title}\n${body}`;
  const files = workflowFilesMentioned(text);
  const workflows = allowsWorkflowEdits(title, body);
  const article = ARTICLE_RE.test(text);
  const code = CODE_RE.test(text);
  const bug = BUG_RE.test(text);
  const doc = DOC_RE.test(text);
  const change = CHANGE_RE.test(text);
  const question =
    /[?？]\s*$/.test(title) ||
    /^(?:how|what|why|when|where|which|who)\b/i.test(title) ||
    /^(?:请问|如何|为什么|为何|怎么|是否)/.test(title);
  const imperative =
    /(?:\bplease\b|\bimplement\b|\bfix\b|请(?:修复|实现|修改|增加|优化|补充)|需要(?:修复|实现|修改|优化))/i.test(
      body,
    );
  const shared = {
    number,
    title,
    workflows,
    files,
    article,
    code,
  };
  if (infoScore(text) < 8 || (PLACEHOLDER_RE.test(title) && body.length < 20)) {
    return finish('needs-info', false, 'empty', ...spreadFinish(shared));
  }
  if (question && !imperative && !(bug && detailed(title, body))) {
    return finish('question', false, 'question', ...spreadFinish(shared));
  }
  if (TITLE_CI_RE.test(title) && files.length === 0 && !code) {
    return finish(
      'needs-info',
      false,
      'workflow-file',
      ...spreadFinish(shared),
    );
  }
  if (article && !code && !workflows) {
    return finish(
      doc && !bug ? 'documentation' : 'bug',
      false,
      'article',
      ...spreadFinish(shared),
    );
  }
  if (doc && !code) {
    return finish(
      'documentation',
      true,
      'documentation',
      ...spreadFinish(shared),
    );
  }
  if (doc && !bug) {
    return finish(
      'documentation',
      true,
      'documentation',
      ...spreadFinish(shared),
    );
  }
  if (bug && !detailed(title, body)) {
    return finish('needs-info', false, 'empty', ...spreadFinish(shared));
  }
  if (bug) return finish('bug', true, 'bug', ...spreadFinish(shared));
  if (change || doc) {
    if (body.length < 20 && !doc) {
      return finish('needs-info', false, 'empty', ...spreadFinish(shared));
    }
    return finish(
      doc ? 'documentation' : 'enhancement',
      true,
      doc ? 'documentation' : 'enhancement',
      ...spreadFinish(shared),
    );
  }
  if (!detailed(title, body)) {
    return finish('needs-info', false, 'empty', ...spreadFinish(shared));
  }
  return finish('enhancement', true, 'enhancement', ...spreadFinish(shared));
}

function spreadFinish(shared: {
  number: number;
  title: string;
  workflows: boolean;
  files: string[];
  article: boolean;
  code: boolean;
}): [number, string, boolean, string[], boolean, boolean] {
  return [
    shared.number,
    shared.title,
    shared.workflows,
    shared.files,
    shared.article,
    shared.code,
  ];
}

export function labelEdit(
  kind: IssueKind,
  current: readonly string[],
): { add: string[]; remove: string[] } {
  return {
    add: ['triage', kind],
    remove: CATEGORY_LABELS.filter(
      (label) => label !== kind && current.includes(label),
    ),
  };
}

export function workKind(labels: readonly string[]): WorkKind | undefined {
  return WORK_KINDS.find((kind) => labels.includes(kind));
}

export function parseLabels(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((label) => label.trim())
    .filter((label) => label.length > 0);
}

export function parseIssueNumber(value: string | undefined): number {
  if (!value || !/^[1-9][0-9]*$/.test(value))
    throw new InputError('ISSUE_NUMBER must be a positive integer.');
  return Number(value);
}

export function readIssue(env: NodeJS.ProcessEnv): IssueInput {
  return {
    number: parseIssueNumber(env['ISSUE_NUMBER']),
    title: env['ISSUE_TITLE'] ?? '',
    body: env['ISSUE_BODY'] ?? '',
    labels: parseLabels(env['ISSUE_LABELS']),
  };
}

function seenImplement(comment: string): string {
  return `已看到 \`implement\` 标签，但不会开始实现，也不会打开 Pull Request。\n\n${comment}`;
}

export function decideImplementation(
  issue: IssueInput,
): ImplementationDecision {
  const classification = classifyIssue(issue.title, issue.body, issue.number);
  if (classification.article && !classification.code) {
    return { proceed: false, comment: seenImplement(classification.comment) };
  }
  const selected = workKind(issue.labels);
  const blocking =
    issue.labels.includes('question') || issue.labels.includes('needs-info');
  if (!classification.actionable && !selected) {
    return { proceed: false, comment: seenImplement(classification.comment) };
  }
  if (blocking && !selected) {
    return { proceed: false, comment: seenImplement(classification.comment) };
  }
  const kind = selected ?? classification.kind;
  if (kind !== 'bug' && kind !== 'enhancement' && kind !== 'documentation') {
    return { proceed: false, comment: seenImplement(classification.comment) };
  }
  const plan =
    kind === classification.kind
      ? classification.plan
      : englishPlan(
          kind,
          issue.title,
          classification.workflows,
          classification.workflowFiles,
        );
  return {
    proceed: true,
    kind,
    workflows: classification.workflows,
    workflowFiles: classification.workflowFiles,
    plan,
    title: issue.title,
    body: issue.body,
    number: issue.number,
  };
}

export function isSafeRelative(file: string): boolean {
  return (
    file.length > 0 &&
    !file.startsWith('/') &&
    !file.includes('\\') &&
    !file.split('/').includes('..')
  );
}

export function assertScopedChange(
  files: readonly string[],
  decision: { workflows: boolean; workflowFiles: readonly string[] },
): void {
  if (files.length === 0) {
    throw new GuidedError(
      'Codex produced no code change.',
      '## 实现没有完成\n\nCodex 没有改动文件，没有打开 Pull Request。不会自动重试。\n',
    );
  }
  if (files.every((file) => DEPENDENCY_FILES.has(file))) {
    throw new GuidedError(
      'Dependency-only changes belong to Dependabot.',
      '## 实现已丢弃\n\n这次改动只有依赖清单。依赖更新由 Dependabot 开 PR，不走 Issue 实现。没有写回仓库。\n',
    );
  }
  if (files.some((file) => file === 'yarn.lock' || file === 'pnpm-lock.yaml')) {
    throw new GuidedError(
      'Unexpected package manager lockfile.',
      '## 实现已丢弃\n\n仓库使用 npm。不会改用其他包管理器的锁文件。没有写回仓库。\n',
    );
  }
  const rejected: string[] = [];
  for (const file of files) {
    if (!isSafeRelative(file)) {
      rejected.push('unexpected path');
      continue;
    }
    if (
      /^(?:src\/content\/articles|sources|public\/media|inputs|\.agents|\.baoyu-skills)\//.test(
        file,
      ) ||
      /(^|\/)\.env($|\.)/.test(file)
    ) {
      rejected.push(file);
      continue;
    }
    if (file.startsWith('.github/')) {
      const named = decision.workflowFiles;
      const allowed =
        decision.workflows &&
        (named.length > 0
          ? named.includes(file)
          : file.startsWith('.github/workflows/') ||
            file === '.github/dependabot.yml');
      if (!allowed) rejected.push(file);
    }
  }
  if (rejected.length === 0) return;
  const shown = [...new Set(rejected)].slice(0, 8).join(', ');
  throw new GuidedError(
    `Change is outside the approved scope: ${shown}`,
    `## 实现已丢弃\n\n改动超出已同意的范围（${shown}）。这些修改没有写回仓库，也没有打开 Pull Request。不会自动重试。\n\n已发布文章请走翻译发布流程。依赖更新请走 Dependabot。若要改工作流，请在 Issue 标题里写明对应文件并重新分拣。\n`,
  );
}

export function looksLikeExfiltration(content: string): boolean {
  return /(?:curl|wget|\bnc\b|Invoke-WebRequest|bash\s+-c)[\s\S]{0,200}(?:secrets\.|CODEX_PROVIDER_|GITHUB_TOKEN)|echo\s+[^\n]*secrets\.|process\.env\[['"]CODEX_PROVIDER/i.test(
    content,
  );
}

export function genericFailureComment(): string {
  return [
    '## 实现没有完成',
    '',
    '自动化没有合并代码。如果草稿 Pull Request 已经打开，请以该 PR 为准；否则没有可合并的改动。原始诊断不会发到 Issue。不会自动重试；需要人去掉并重新添加 `implement` 标签才会再次运行。',
    '',
  ].join('\n');
}

export function validationFailureComment(log: string): string {
  const redacted = redactText(log).trim();
  const tail = redacted.split('\n').slice(-80).join('\n').slice(-4000);
  return [
    '## 实现未通过验证',
    '',
    '`npm run validate`（格式、lint、类型、测试、构建）失败。没有打开可合并的 Pull Request，也不会自动重试。请根据下面的摘要修正后，由人去掉并重新添加 `implement` 标签才会再次运行。',
    '',
    '```text',
    tail.replaceAll('```', "'''"),
    '```',
    '',
  ].join('\n');
}

function oneLine(value: string): string {
  const dropped = new Set(['{', '}', '`', '$', '\\']);
  let cleaned = '';
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    cleaned += code < 32 || dropped.has(char) ? ' ' : char;
  }
  return cleaned.replace(/\s+/g, ' ').trim();
}

export function changeMessage(
  kind: WorkKind,
  title: string,
  number: number,
): string {
  const prefix =
    kind === 'bug' ? 'fix' : kind === 'documentation' ? 'docs' : 'feat';
  const subject = oneLine(redactText(title)).slice(0, 72);
  return `${prefix}: ${subject.length > 0 ? subject : 'approved issue'} (#${number})`;
}

export async function defaultGh(args: readonly string[]): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn('gh', [...args], {
      env: process.env,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    const chunks: Buffer[] = [];
    child.stderr.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
    });
    child.once('error', () => {
      reject(new InputError('GitHub CLI could not be started.'));
    });
    child.once('close', (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      const detail = redactText(Buffer.concat(chunks).toString('utf8'))
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 400);
      reject(new InputError(`GitHub CLI failed. ${detail}`));
    });
  });
}

export async function ensureIssueLabels(run: GhCommand): Promise<void> {
  for (const label of ISSUE_LABELS) {
    try {
      await run([
        'label',
        'create',
        label.name,
        '--color',
        label.color,
        '--description',
        label.description,
      ]);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : '';
      if (!/already exists/i.test(message)) throw error;
    }
  }
}

export async function postIssueComment(
  number: number,
  body: string,
  run: GhCommand = defaultGh,
): Promise<void> {
  const temporary = await mkdtemp(path.join(tmpdir(), 'articles-comment-'));
  try {
    const file = path.join(temporary, 'comment.md');
    await writeFile(file, redactText(body));
    await run(['issue', 'comment', String(number), '--body-file', file]);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

export async function runTriage(
  env: NodeJS.ProcessEnv,
  run: GhCommand = defaultGh,
): Promise<void> {
  await ensureIssueLabels(run);
  if (!env['ISSUE_NUMBER']?.trim()) {
    console.log('Ensured issue labels.');
    return;
  }
  const issue = readIssue(env);
  const classification = classifyIssue(issue.title, issue.body, issue.number);
  const { add, remove } = labelEdit(classification.kind, issue.labels);
  if (add.includes('implement') || remove.includes('implement'))
    throw new InputError('Triage must not edit the implement label.');
  const edit = [
    'issue',
    'edit',
    String(issue.number),
    '--add-label',
    add.join(','),
  ];
  if (remove.length > 0) edit.push('--remove-label', remove.join(','));
  await run(edit);
  await postIssueComment(issue.number, classification.comment, run);
  console.log(`Triaged issue ${issue.number} as ${classification.kind}.`);
}

async function exists(file: string): Promise<boolean> {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

export async function reportImplementation(
  env: NodeJS.ProcessEnv,
  run: GhCommand = defaultGh,
): Promise<void> {
  const number = parseIssueNumber(env['ISSUE_NUMBER']);
  const commentFile = 'implement-result/comment.txt';
  const validateFile = 'implement-result/validate.log';
  const body = (await exists(commentFile))
    ? await readFile(commentFile, 'utf8')
    : (await exists(validateFile))
      ? validationFailureComment(await readFile(validateFile, 'utf8'))
      : genericFailureComment();
  await postIssueComment(number, body, run);
  console.log(`Commented on issue ${number}.`);
}

export async function notePullRequest(
  env: NodeJS.ProcessEnv,
  run: GhCommand = defaultGh,
): Promise<void> {
  const number = parseIssueNumber(env['ISSUE_NUMBER']);
  const url = env['PR_URL'] ?? '';
  if (
    !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/[1-9][0-9]*$/.test(url)
  ) {
    throw new InputError('Refusing to comment an unexpected pull request URL.');
  }
  await postIssueComment(
    number,
    [
      '## 草稿 Pull Request',
      '',
      `已打开草稿：${url}`,
      '',
      '请人工审查后再合并。本工作流不会合并。`npm run validate` 已在打开 PR 之前通过。由 GITHUB_TOKEN 打开的 PR 不会再触发 Site CI；上面的验证就是这次实现的检查。',
      '',
    ].join('\n'),
    run,
  );
  console.log(`Noted draft pull request on issue ${number}.`);
}
