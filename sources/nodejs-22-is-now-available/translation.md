# Node.js 22 现已发布！

[TNJP](https://github.com/nodejs)

Node.js 项目

Node.js 22 现已发布！

我们很高兴宣布 Node.js 22 正式发布！本次更新的亮点包括通过 require() 加载 ES 模块、WebSocket 客户端、V8 JavaScript 引擎更新等。

Node.js 22 将于 10 月进入长期支持（LTS）阶段。在此之前，它会作为“Current”版本持续六个月。欢迎探索此版本的新功能及其优势，并评估它们对应用的潜在影响。

项目在多个领域持续推进，许多新功能和修复也已进入现有的 LTS 版本。因此，Node.js 22 的[变更日志](https://github.com/nodejs/node/releases/tag/v22.0.0)所列的内容，只是自上一个主要版本发布以来所有功能和工作的一小部分。本文将结合这些变更，进一步介绍相关工作的背景。

有关发布策略的更多信息，请参阅 <https://github.com/nodejs/release>。

下载 Node.js 22.0.0，请访问：[https://nodejs.org/download/current/](https://nodejs.org/en/download/current/)。[版本发布说明](https://nodejs.org/en/blog/release/v22.0.0)列出了此版本包含的全部提交。

### [主要变更](#notable-changes)

#### [V8 更新至 12.4](#v8-update-to-124)

V8 12.4 带来了 WebAssembly 垃圾回收、[Array.fromAsync](https://tc39.es/proposal-array-from-async/)、[Set 方法](https://tc39.es/proposal-set-methods/)和[迭代器辅助方法](https://tc39.es/proposal-iterator-helpers/)等新功能。

由 Michaël Zasso 贡献，见 [#52465](https://github.com/nodejs/node/pull/52465)。

#### [Maglev](#maglev)

在受支持的架构上，V8 的 Maglev 编译器现已默认启用（<https://v8.dev/blog/maglev>）。Maglev 可提升短生命周期 CLI 程序的性能。

由 Keyhan Vakil 贡献，见 [#51360](https://github.com/nodejs/node/pull/51360)。

#### [支持通过 require() 加载同步 ESM 模块图](#support-requireing-synchronous-esm-graphs)

此版本通过 `--experimental-require-module` 标志，为同步 ESM 模块图增加了 `require()` 支持。

启用 `--experimental-require-module` 后，如果 `require()` 加载的 ECMAScript 模块满足以下条件：

* 最近的 package.json 文件中有 "type": "module" 字段，或文件扩展名为 .mjs，明确标识其为 ES 模块。
* 完全同步（不包含顶层 await）。

`require()` 就会将目标模块作为 ES 模块加载，并返回模块命名空间对象。此时，它与动态 `import()` 类似，但会同步执行，并直接返回命名空间对象。我们计划在未来默认启用 `require(esm)`，无需再使用该标志。

由 Joyee Cheung 贡献，见 [#51977](https://github.com/nodejs/node/pull/51977)。

#### [运行 package.json 脚本](#running-packagejson-scripts)

Node.js 22 新增一项实验性功能：通过命令行标志 `node --run <script-in-package-json>` 执行 `package.json` 中的脚本。它也支持 `node --run test`，用于执行 `package.json` 的 scripts 中定义的 test 命令。

由 Yagiz Nizipli 贡献，见 [#52190](https://github.com/nodejs/node/pull/52190)。

#### [流的默认高水位线](#stream-default-high-water-mark)

流的默认高水位线从 16KiB 提高到 64KiB。这通常能提升性能，但也会略微增加内存用量。建议在内存敏感的环境中显式设置 `setDefaultHighWaterMark`。

由 Robert Nagy 贡献，见 [#52037](https://github.com/nodejs/node/pull/52037)。

#### [监视模式（node --watch）](#watch-mode-node---watch)

从此版本开始，监视模式被视为稳定功能。在该模式下，受监视文件发生变化时，Node.js 进程会重新启动。

由 Moshe Atlow 贡献，见 [#52074](https://github.com/nodejs/node/pull/52074)。

#### [WebSocket](#websocket)

此前需要通过 `--experimental-websocket` 标志启用的浏览器兼容 WebSocket 实现，现在将默认启用。这使 Node.js 无需外部依赖即可使用 WebSocket 客户端。

由 Undici 团队和 Aras Abbasi 贡献，见 [#51594](https://github.com/nodejs/node/pull/51594)。

#### [glob 和 globSync](#glob-and-globsync)

此版本为 `node:fs` 模块新增了用于模式匹配的 `glob` 和 `globSync` 函数。开发者现在可以使用它们按指定模式匹配文件路径。

由 Moshe Atlow 贡献，见 [#51912](https://github.com/nodejs/node/pull/51912)。

#### [提升 AbortSignal 创建性能](#improve-performance-of-abortsignal-creation)

此版本提高了创建 `AbortSignal` 实例的效率，从而显著提升了 `fetch` 和测试运行器的性能。

由 Raz Luvaton 贡献，见 [#52505](https://github.com/nodejs/node/pull/52505)。

## [参与和反馈](#call-to-action)

欢迎试用 Node.js 22！我们期待收到反馈。使用 Node.js 22 测试应用和模块，有助于确保项目与 Node.js 的最新变更和功能兼容。

另外，Node.js 18 将于 2025 年 4 月结束生命周期，因此建议开始规划升级至 Node.js 20（LTS）或即将进入 LTS 阶段的 Node.js 22。

展望未来，[Next-10](https://github.com/nodejs/next-10) 团队正在开展一项生态调查。欢迎参与，共同塑造 Node.js 的未来。请[在此提交反馈](https://linuxfoundation.surveymonkey.com/r/nodenext10survey24)。

[上一篇：Node.js 在 Discord 上推出官方社区空间](https://nodejs.org/en/blog/announcements/official-discord-launch-announcement)[下一篇：深入了解 Node.js 网站重新设计](https://nodejs.org/en/blog/announcements/diving-into-the-nodejs-website-redesign)
