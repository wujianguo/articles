# Articles

A small bilingual reading journal built with Astro 7 and TypeScript, scaffolded with the official `create-astro` minimal template. English and Simplified Chinese appear side by side on desktop and in sequence on mobile.

Site: <https://wujianguo.github.io/articles/>. This is a public GitHub Pages project site; `astro.config.ts` sets `site` and `base: '/articles/'`.

## Development and validation

Use Node 24 and `npm ci`. `npm run dev` starts the development server. `npm run format` formats source files. `npm run lint`, `npm run check` and `npm test` are available individually. Do not use a local production build for acceptance: push and inspect **Site CI and Pages** in GitHub Actions. It runs formatting, ESLint (including no `any` and no type assertions), Astro/TypeScript checks, behavioral tests and the production build.

The site includes published translations and imported, previously translated articles. Tests use fictional pipeline fixtures and also verify the checked-in articles, original archives and shared media hashes.

## Translate and publish

1. A repository owner configures the Actions secret `CODEX_PROVIDER_API_KEY` and the Actions secret `CODEX_PROVIDER_BASE_URL`. The endpoint must support the Responses API used by Codex. Optionally set the non-sensitive repository variable `TRANSLATION_MODEL`; the default is `gpt-6-sol`. `GITHUB_TOKEN` is supplied by GitHub for PR creation.
2. Open **Actions → Translate and publish article → Run workflow**, on `main`. Supply a public article URL or a checked-in file such as `inputs/article.md`. An optional `slug` controls the article URL. For file input, `original_url` preserves the publisher URL; without it, the source links to the input file at the triggering commit.
3. The action extracts the article, downloads direct images/audio/video, installs the official Codex CLI with `npm install --global @openai/codex` and the skill runtime, invokes `codex exec` through `npm run translate:codex`, validates the site in Actions and opens a PR. The reusable publish workflow checks that the PR only adds article/source/media files, validates the exact merge candidate (including protected content), then merges the expected head SHA. Publication is automatic; the PR retains the source and change history for review.
4. After the merge, the publish workflow directly calls `.github/workflows/deploy.yml` with the merged SHA. It rebuilds and deploys using Pages Actions (`build_type: workflow`); the translation run only succeeds when deployment succeeds. Human pushes/merges to `main` also run Site CI and Pages. PR checks never deploy.

The translation workflow `.github/workflows/translate.yml` checks both provider configuration names before checkout, fetching, Codex or PR creation, and fails explicitly listing the missing names. Its check is independent of site CI and Pages. No secret should be placed in an input file, URL, article, environment file committed to Git, issue, PR body or log. Provider configuration is generated under a temporary `CODEX_HOME` using `base_url`, `env_key` and `wire_api = "responses"`. Codex runs in a separate temporary workspace with the skill and article, with workspace-write sandboxing and shell network access disabled. Provider configuration and raw Codex output are never printed or uploaded; temporary files are removed on completion or failure.

GitHub must allow Actions to create pull requests under **Settings → Actions → General → Workflow permissions**. The translation action uses the built-in token with contents/PR write permission. GitHub may create approval-required PR checks for PRs opened by that token; these are not evidence of a passed check. The publish workflow performs its own full validation before merging and calls Pages directly, so it needs neither a PAT nor approval of the separate PR run. It rejects a changed PR head or main base and does not bypass branch rules. If rules later require external PR checks, those checks must be satisfied before the merge. If deployment fails after a successful merge, rerun the failed Pages jobs or run Site CI and Pages on main; do not retranslate.

For an already-translated content-only PR, run **Publish existing article PR** on `main` with `pull_number` and its full `expected_head` SHA. This uses the same validation/merge/deployment path without calling Codex. No additional secret or variable is needed.

## Repository issues

File a GitHub Issue for a bug or a change to this repository. Publishing an article does not use Issues. Article translation and publication stay on **Translate and publish article**, **Publish existing article PR**, and **Site CI and Pages**.

Issue comments are in Chinese. The repository owner is 吴建国. This is a public repository: the triage run only adds labels and comments. It never changes code and never adds the `implement` label.

1. Open or reopen an Issue. **Triage issue** reads the title and body, creates any missing labels (`triage`, `bug`, `enhancement`, `documentation`, `question`, `needs-info`, `implement`), classifies the Issue, and comments. You can also run **Triage issue** manually once so the labels exist before the first Issue. Existing labels are left unchanged.
2. A question, or an Issue that does not yet say what should change, stops after that comment. The comment has no implementation plan.
3. An actionable bug, optimization/enhancement, or documentation Issue gets a short plan in the comment: what would change, and the main risks. After you agree, add the `implement` label. Adding a label needs permission to edit labels. Triage uses the built-in `GITHUB_TOKEN`, which does not start another workflow; do not add a personal access token to chain triage into implementation.
4. **Implement approved issue** starts only when a person adds `implement`. It checks the existing Actions secrets `CODEX_PROVIDER_API_KEY` and `CODEX_PROVIDER_BASE_URL` before checkout, installs the official Codex CLI with `npm install --global @openai/codex`, and uses the optional variable `TRANSLATION_MODEL` (default `gpt-6-sol`). It makes a focused change, runs `npm run validate` (format, lint, types, tests, build), and opens a draft pull request linked with `Fixes #N`. It does not merge. If the change or validation fails, it comments on the Issue and stops. It does not retry until a person removes `implement` and adds it again.
5. Review that draft pull request and merge it yourself. A pull request opened with `GITHUB_TOKEN` does not start Site CI. The validate step inside the implementation workflow is the check for that run.

Issue text is untrusted data. Implementation follows the plan from the classifier, does not rewrite published articles (`src/content/articles/`, `sources/`, `public/media/`), and does not edit workflow files unless the Issue title clearly names one. Do not put secrets in an Issue. Dependency updates stay on Dependabot pull requests: Dependabot checks npm dependencies at `/` and GitHub Actions at `/` every week.

## Content contract

`src/content/articles/<slug>.json` is the validated Astro content entry. `sources/<slug>/` contains the raw source, normalized English `original.md`, `translation.md`, `01-analysis.md`, `02-prompt.md`, optional skill `chunks/` artifacts and `manifest.json`. `public/media/<slug>/` contains hash-named original media. Both languages reference the same `/articles/media/` files. Raw source is archived unchanged; normalized English may change Markdown delimiters and resolves links/media URLs. After Codex produces the Chinese Markdown, deterministic validation rejects changes to code, link destinations, images and raw HTML media before creating the content entry. Rendered HTML is sanitized.

Previously translated imports additionally keep byte-identical Markdown and SOURCE.md in `sources/<slug>/archive/`, with SHA-256 values in `manifest.json`. The manifest maps archived media paths to hash-named shared files. Publication removes metadata frontmatter and changes only those media references; it does not retranslate text or alter the archive. Content tests verify raw-file/media hashes, exact normalized edition equality, code blocks and rendered link/media destinations. Existing translation formatting and localized HTML labels are preserved. New Codex translations continue through the strict protection gate below.

Protection compares parsed values and occurrence counts, allowing natural Chinese word order. It resolves reference-style links/images to their destinations, accepts equivalent Markdown delimiters, and allows Markdown image alt/title and link label/title translation. Code block contents/language/metadata, inline code values, resolved hrefs, image sources and raw HTML remain protected; duplicate occurrences cannot be dropped or added. The gate checks preservation, while human review checks meaning and whether links/code appear in the correct context. No automatic node replacement is performed.

On a protection failure, the log lists missing/added node kinds, source-side line numbers and bounded snippets (a changed value appears as missing plus added). The workflow uploads `protected-content-diff-<run_id>` for seven days with only `original.md`, `translation.md` and `protected-diff.json`. Known runtime credential and provider values are redacted; private model output is rejected before this artifact is created. No provider diagnostics, config, environment dump or skill workspace is uploaded. Evidence stays outside the article/PR paths, and failure still prevents PR creation. Inspect the diff before retrying; do not bypass the gate.

The vendored `.agents/skills/baoyu-translate/` is baoyu-translate 1.117.3, including its references, TypeScript chunker and MIT license. Codex is explicitly instructed to load and execute this skill, producing its normal-mode analysis, assembled prompt and translation; long articles use its chunking script and shared glossary. `.baoyu-skills/baoyu-translate/EXTEND.md` sets zh-CN, normal mode, technical audience and technical style. The original vendor files are kept intact and excluded from application formatting/lint/type checks; a nested npm lockfile makes the chunker's dependency install reproducible. Media pixels/audio are not translated, transcribed, overlaid or re-encoded. Review text-heavy images in their original language.

Tests use small fixtures and a mocked Codex executor, including a Node.js 22 sentence reproducing a real translation's reordered inline code. They check the real workflow's missing-configuration gate, bundled skill, invocation/configuration contract, output boundaries, protected-content diagnostics and shared-media preservation. They do not prove real provider access or translation quality. No real article translation is required for CI acceptance.

Supported files: Markdown (including GFM tables and YAML frontmatter), plain text and HTML. Local inputs and their media must reside inside `inputs/`; paths and symlinks cannot escape it. URL sources use static HTML extraction (an article/main element, or Mozilla Readability); JavaScript-only, authenticated or paywalled pages need an exported file. Raw HTML inside Markdown supports image/audio/video and external iframe sources; other raw HTML needs an HTML file input. HTML tables and code are preserved by Turndown's GFM conversion.

Direct media fetch failures fail the job instead of silently omitting media. Embedded players such as YouTube are retained as source links and marked `external-embed` in the manifest; this action does not extract protected streams. Limits: 5 MiB source, 180,000 Markdown characters, 100 direct media files, 40 MiB per file, 200 MiB total media. Split unusually large articles/blocks. Reusing an existing slug fails; no article is overwritten. Translation quality and access to the selected model still need a real run after the provider configuration is supplied.

## Documentation used

- [Astro GitHub Pages deployment](https://docs.astro.build/en/guides/deploy/github/)
- [Astro content collections](https://docs.astro.build/en/guides/content-collections/)
- [GitHub Pages REST configuration](https://docs.github.com/en/rest/pages/pages)
- [Readability](https://github.com/mozilla/readability), [Turndown](https://github.com/mixmark-io/turndown), [remark](https://github.com/remarkjs/remark), [rehype-sanitize](https://github.com/rehypejs/rehype-sanitize)
- [baoyu-translate](https://github.com/JimLiu/baoyu-skills/tree/main/skills/baoyu-translate)

- [Official Codex CLI installation](https://github.com/openai/codex#installing-and-running-codex-cli)
- [Codex configuration reference](https://developers.openai.com/codex/config-reference), [official configuration schema](https://github.com/openai/codex/blob/main/codex-rs/core/config.schema.json), [noninteractive execution](https://developers.openai.com/codex/noninteractive)

- [GitHub workflow triggers and GITHUB_TOKEN exceptions](https://docs.github.com/en/actions/how-tos/writing-workflows/choosing-when-your-workflow-runs/triggering-a-workflow)
- [Issues events](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#issues)
- [Dependabot options reference](https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference)
- [Reusable workflows and token permissions](https://docs.github.com/en/actions/how-tos/reuse-automations/reuse-workflows)
- [Pull request merge API and head SHA condition](https://docs.github.com/en/rest/pulls/pulls#merge-a-pull-request)
