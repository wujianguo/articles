# 如何构建一个你真正会用的软件工厂

作者：Ben Holmes（@BHolmesDev）

发布时间：2026-11-24 22:11:23 UTC（2026-11-25 06:11:23 Asia/Shanghai）

来源：[X 文章](https://x.com/i/article/2125313266192887808) · [原始帖子](https://x.com/BHolmesDev/status/2125351601431089418)

![文章封面](/articles/media/how-to-build-a-software-factory-youll-actually-use/6fa112332c737913.jpg)

软件工厂（software factory）有无数种定义。我们团队采用的是这一种：

> *在云端运行的自动化循环，通过编排智能体，持续构建越来越好的软件。*

许多团队把注意力放在**自动化循环**上，试图把积压的 issue 交给智能体处理，以加快开发速度。从这里入手很容易……但许多团队最终得到的，却是一个自己不信任的黑箱，或是一台不断产出无人阅读的 PR 的“垃圾代码喷射器”。

所以我认为，我们应该关注定义中的另外两点：**在云端运行**，以及**软件质量持续提升：**

- **在云端运行：**把所有人关于如何让智能体写出更好代码的知识汇集起来。

- **软件质量持续提升：**将这些知识系统化，形成分步执行的工作流，让整个团队和智能体都能参与、衡量并改进。

我会带你走一遍这个演进过程：从简单的待办事项自动化开始，逐步把它变成一个你*愿意*审查其产出 PR 的软件工厂。

我们将讨论：

- 如何用蓝图（blueprint）描述一个基本的实现流水线，再接入待办事项列表，观察它的表现

- 在哪些环节通过需求分诊（triage）和规格说明（spec）编写，引入开发者对产品需求的判断

- 如何给智能体一台计算机，让它验证自己的工作

- 如何评估合并风险（merge risk），让你一眼看出哪些 PR 最需要仔细审查

这套流程可以用于任何智能体配置。如果你想跟着实践，可以查看[软件工厂课程的第 2 单元](https://www.warp.dev/learn/build-a-self-improving-software-factory/build-your-factory)，创建自己的工厂。

## 定义工厂

要构建处理待办事项的智能体，我们先列出它应当依次执行的步骤。可以把这些步骤写成一个 Markdown 技能：

```markdown
1. Take in the user’s request, including any links and attachments.
2. Implement the change in the repository and run static checks.
3. Open a draft pull request and send the user a link with a summary.
```

这很简单。如果再为任务看板应用（GitHub、Linear、Jira 等）接入 MCP 服务，我们还可以直接在日常工作的地方审查产出。

不过，这种写法的执行方式还不够*确定*。如果我们想强制规定每一步的输入和输出结构呢？或者把不同步骤分配到不同的智能体沙箱，以管理上下文窗口？又或者，把这些步骤转换成清晰的可视化图形或状态图？

为了获得这种灵活性，我们把这些步骤转成 YAML 模板。

下面是一种可用的表示方式，采用了 [Warp Factories](https://warp.dev/factories) 的“蓝图”格式：

```yaml
blueprint:
  worker: foreman
  start:
    to: implement
  stages:
    implement:
      worker: builder
      inputs: |-
        request: the requester's ask in its exact words, with links and attachments.
      outputs: |-
        pr: the pull request that was opened or updated.
      prompt:
        file: stages/implement.md
      to: handoff
    handoff:
      worker: foreman
      inputs: |-
        report: the builder's result, summary, and links.
      prompt: Deliver the PR to the requester.
      to: end
```

我们来逐项说明这些属性：

**prompt** 告诉智能体在该阶段（stage）要做什么。我们把实现阶段的提示词放在独立的 Markdown 文件中，方便随时修改。目前，它只要求智能体实现改动并运行静态检查。`to` 字段指定下一步流向哪里。

**inputs** 描述一个阶段期望接收什么。在这里，实现阶段接收一个 `request`，其中包含用户的原始要求、链接和附件。**outputs** 描述它应该返回什么；本例中是一个 `pr`。

最后，**workers** 是彼此独立的沙箱，可以把某个阶段的工作分配给它们。这些执行单元（worker）在本例中有两个，各自拥有独立的上下文窗口：一个是与用户沟通的工头（foreman），另一个是编写代码的构建者（builder）。这样，我们就有了一个可以随时询问进度的前台智能体，同时后台智能体可以不受打扰地工作。

用这种方式描述工作流，有两个实用的好处。首先，我们有了具名的输入和结构化的输出，因此每次运行都被要求返回相同结构的结果。

其次，这种格式能让我们把工作在系统中的流转过程可视化。我们围绕它在 Warp 中构建了一个可视化工具，你可以跟踪各个阶段，并查看当前由哪个执行单元处理任务：

![一个更复杂的软件工厂预览，增加了需求分诊、规格说明编写和审查步骤。](/articles/media/how-to-build-a-software-factory-youll-actually-use/59335fd823195cdf.jpg)

*一个更复杂的软件工厂预览，增加了需求分诊、规格说明编写和审查步骤。*

这种格式也让我们能够生成调试工具，了解哪些智能体正在处理流水线中的哪些步骤。

下面是我们自己的调试工具预览，用于跟踪这条双智能体流水线中“工头”和“构建者”执行的工作：

![每个带标签的 issue 对应一次运行](/articles/media/how-to-build-a-software-factory-youll-actually-use/14e43c9679a4768f.jpg)

*每个带标签的 issue 对应一次运行，并附有该 issue 和最终 PR 的链接。[课程示例](https://www.warp.dev/learn/build-a-self-improving-software-factory/connect-an-issue-backlog)。*

## 检验代码质量

定义好工厂之后，我们用一份积压的 issue 列表，给它一些真实工作。

首先，需要一个触发器，把工作送入工厂。下面是 Warp Factories 中的一个定义示例：只要有 GitHub issue 被打上 `factory` 标签，就会启动一个工厂任务：

```markdown
---
triggers:
  - provider: github
    event: issue_labeled
    filter:
      repos: [YOUR_GITHUB_ORG/my-markdown-app]
      labels: [factory]
      skip_bots: self
---
Use the issue that triggered this run as the request:

- author: the requester
- URL: the issue this work tracks; link the pull request on it
- title / body: the description to follow
```

把十个积压的 issue 送入工厂后，结果如下：

![工厂处理十个 issue 后的结果](/articles/media/how-to-build-a-software-factory-youll-actually-use/82a1be2d7c663319.jpg)

对于规模小、定义清晰的修复，这种方式表现相当不错。以[这个原生桌面应用](https://github.com/warpdotdev-demos/warp-learn-markdown-app)为例，使用开放权重模型完成一个小规模实现，每个 issue 的成本不到一美元。

但对于更深入的功能开发，这些 PR 还需要仔细检查。如果你只是告诉智能体“去实现吧”，它会凭感觉替你做出哪些产品决策？

## 通过需求分诊和规格说明引入人工判断

以我们应用中的这个 issue 为例：

> *在文件侧边栏中，添加一种一次性展开或折叠所有文件夹的方式。*

问题描述很清楚，但如果这个 issue 交给我，我大概会先问几个问题：

- 我们真的想在产品中增加这个交互入口吗？

- 如果要加，应该放在哪里？侧边栏中的新按钮、文件夹的右键菜单、macOS 菜单栏中的 View 菜单，还是其他地方？

问题是，无论需求有多模糊，我们处理待办事项的智能体都急着写代码。把这个 issue 交给它后，我们收到了这样的 PR：

![未经需求分诊或规格说明直接实现的结果](/articles/media/how-to-build-a-software-factory-youll-actually-use/8667f7aab94fe420.png)

这个方案确实能用。但就我个人而言，我更倾向于用一个切换按钮，而不是两个独立控件；或者把这个选项放到一个不那么显眼的地方，比如应用的菜单栏。

需求中悬而未决的问题越多，智能体出错的可能性就越大。“垃圾代码喷射器”就是这样产生的：智能体缺乏人工判断，却不停地产出改动。在实现智能体放手大干之前，我们需要设置一道“审批关卡”（gate）。

为此，我们在实现之前增加两个阶段：**需求分诊**和**规格说明编写**。

**需求分诊**负责路由。它会调研请求，并在三条路径中做出选择：

- 这是一个定义清晰的改动，可以直接进入实现

- 这是一个仍有产品决策未定的功能，需要先协作讨论

- 这是一个只需要回答的问题，完全不需要实现

如果选中第（2）条，就进入**规格说明**阶段。这样，智能体可以提前提问，与开发者一起确定具体要实现什么。随后，智能体会编写规格说明，描述产品行为和技术方案，供实现阶段使用。我们可以把整个流程写进前面的蓝图：

```yaml
blueprint:
  worker: foreman
  start:
    to: triage
  stages:
    triage:
      worker: builder
      inputs: |-
        request: the requester's ask in its exact words, with links and attachments.
      outputs: |-
        goal: answer, change, or unclear.
        issue: the issue URL, or the decision that the work needs no issue.
        complexity: the assessed size, and any behavior choices left open.
        spec: whether a spec is needed, and why.
      prompt:
        file: stages/triage.md
      to:
        - stage: spec
          when: A spec is needed, or the requester asked for one.
        - stage: implement
          when: The goal is a change, and no spec is needed.
        - stage: handoff
          when: Otherwise. The request was answer-only, or is unclear and waiting on the requester.
    spec:
      worker: builder
      inputs: |-
        request: the requester's ask in its exact words, with links and attachments.
      outputs: |-
        spec_pr: the draft pull request holding the committed spec.
        decisions: the choices the requester made, and the assumptions recorded.
      prompt:
        file: stages/spec.md
      to:
        - stage: implement
          when: The requester approved the spec.
        - stage: spec
          when: The requester gave feedback on the spec. Revise it on the same branch and pull request.
    implement:
      worker: builder
      inputs: |-
        request: the requester's ask in its exact words, with links and attachments.
        triage: the triage outputs, with the request they came from.
        spec: the approved spec pull request, when there is one.
      outputs: |-
        pr: the pull request that was opened or updated.
      prompt:
        file: stages/implement.md
      to: handoff
    handoff:
      worker: foreman
      inputs: |-
        report: the worker's result, summary, and links.
      prompt: Deliver the result to the requester, including the PR link when there is one.
      to: end
```

这里，`triage` 通过 `to` 字段列出可选路径，供智能体做出判断；`implement` 现在则要求输入需求分诊结果，以及可选的规格说明文档。

规格说明用作实现时的上下文，其中的验证部分则成为后续检查工作的清单。我们的明确主张是像提交代码一样提交这份规格说明，不过它也可以只保存在内存中。你可以在 Warp Learn 课程的[“添加需求分诊和规格说明编写阶段”](https://www.warp.dev/learn/build-a-self-improving-software-factory/tackle-larger-features-with-specs#adding-stages-for-triage-and-speccing)中找到需求分诊和规格说明提示词的示例。

当我们用这套流程处理文件夹需求时，智能体没有立刻开始写代码，而是先提出了问题：

- **入口位置：**“全部展开”和“全部折叠”应该放在哪里？

- **作用范围：**操作应该作用于侧边栏中的所有文件夹，还是仅作用于选中的文件夹及其子文件夹？

- **已打开的文件：**执行“全部折叠”后，包含当前打开文件的那条目录分支应该怎样处理？

最后一个问题其实是我没有想到的边界情况。如果你多次用过 [Matt Pocock 的 /grill-me 技能](https://www.aihero.dev/skills-grill-me)，大概也经历过这样的时刻！现在，智能体能只在关键时刻，恰当地追问我们。

在这个例子中，我的回答是：放进 View 菜单，作用于所有文件夹，并让已打开文件所在的文件夹保持展开。结果如下：

![遵循已批准规格说明的实现结果](/articles/media/how-to-build-a-software-factory-youll-actually-use/f3a404a0c4a01e84.jpg)

*现在，实现遵循了已批准的规格说明：macOS 的 View 菜单中加入了 Expand All Folders 和 Collapse All Folders。[课程示例](https://www.warp.dev/learn/build-a-self-improving-software-factory/tackle-larger-features-with-specs)。*

## 给智能体一台计算机，让它验证自己的工作

我们已经在实现*之前*引入了人工判断。现在讨论另一端：创建 PR 之前的验证。

为了拿到上面的实现截图，我必须把分支拉到自己的机器上，完整运行应用，再想清楚需要逐一点击哪些用户流程。只有这样，我才能相信这个 PR 的实际表现与描述一致。

当然，在本地检出改动来检查没有问题。在 AI 出现之前，审查同事的改动时，这甚至是理所当然的事。但问问自己：如果 PR 作者没有在自己的机器上测试过，你还愿意把这个 PR 拉下来吗？大概不会。那么，为什么我们能接受智能体这么做？

我们来教智能体如何在计算机上测试。这需要计算机操作（computer use）能力，让智能体能够搭建模拟环境，通过点击操作，完整测试自己构建的应用。如今已有多种智能体运行框架支持这种能力，而 [Warp Factories 已将它内置到执行单元的沙箱中](https://docs.warp.dev/agents/capabilities/computer-use/)。

我们把应用专属的操作说明写成一个技能。对于这个 Electron 应用，我们的 [UI 验证技能](https://www.warp.dev/learn/build-a-self-improving-software-factory/add-verification-and-merge-risk#teach-workers-to-verify-their-work)说明了如何启动应用、连接 DevTools、走完需求中的流程并记录证据：

```markdown
---
name: ui-verification
description: Prove a user-facing change works by driving the running app with computer use, and add a Visual proof section to the pull request description.
---
# UI verification

Use this whenever a change affects something a user can see or click.

## Start the app

Run `MARKY_DESKTOP_ENABLE_CDP=1 pnpm dev:desktop`.
Read the terminal output for the playground path and DevTools endpoint.
Use the auto-opened editable playground for verification.

## Walk the path

Walk the exact path the request describes. For a bug, show the symptom
is gone. For a feature, show the new behavior and its key interactions.
Use computer use to see and record the app. Prefer the Chrome DevTools
Protocol endpoint for interaction-heavy steps.

## Record the proof

Record a video of the flow. Add a screenshot for a final state worth
inspecting closely. Add a Visual proof section to the PR describing
the path you walked and what each recording or screenshot shows.
If the app cannot launch or the path cannot be reached, say so.

## Gotchas

- Screenshots are DPR 2: CSS pixels times 2.
- Right clicks need real Input.dispatchMouseEvent events; synthetic
  contextmenu events do not open base-ui context menus.
```

*注：“gotchas”是智能体在反复测试这个技能的过程中发现的实用经验。我在 [AI Engineer 关于自我改进的演讲](https://www.youtube.com/watch?v=pz74r-4dGfQ)中，更深入地介绍了如何训练智能体记录这些知识。*

现在，智能体有了一个可在创建 PR 前验证自身工作的技能。下面是智能体使用这个技能后添加的“可视化证据”章节示例，验证了它为窄屏实现的滑出式侧边栏：

![PR 中附带的可视化证据](/articles/media/how-to-build-a-software-factory-youll-actually-use/15a6ef3a69161183.jpg)

*PR 中附带的可视化证据：智能体走过的操作路径、录屏，以及前后对比截图。[课程示例](https://www.warp.dev/learn/build-a-self-improving-software-factory/add-verification-and-merge-risk)。*

<video controls preload="metadata" poster="/articles/media/how-to-build-a-software-factory-youll-actually-use/3835eecd02ab092a.jpg" src="/articles/media/how-to-build-a-software-factory-youll-actually-use/0f8cd4f56a184601.mp4">
  <a href="/articles/media/how-to-build-a-software-factory-youll-actually-use/0f8cd4f56a184601.mp4">观看滑出式菜单演示（MP4）</a>
</video>

[下载 / 播放视频](/articles/media/how-to-build-a-software-factory-youll-actually-use/0f8cd4f56a184601.mp4) · [视频预览图](/articles/media/how-to-build-a-software-factory-youll-actually-use/3835eecd02ab092a.jpg)

*生成的录屏展示了滑出式菜单的行为。Warp Factories 会[自动剪掉空白等待片段，并高亮鼠标点击](https://x.com/varoonkodithala/status/2113386434086207875?a=aDuPcZNJHFz5wPNF9Kw&s=20)。*

## 评估合并风险

有了验证机制，我们再来看看那一整墙已完成的工厂运行记录：

收件箱里有相当多的 PR 等待审查。哪些风险高、哪些尚未完成、哪些只需快速查看描述就可以合并，很难一眼分辨。我需要一种评估方法，不必逐个点开每份 diff。

这就是合并风险评估的作用。我们把自己的方法整理成了一个技能，你可以[前往 warp.dev/merge-risk 下载](https://www.warp.dev/merge-risk)，亲自试试。它让智能体从五个方面评估自己的工作：

- **对齐程度：**代码是否与 PR 描述和 issue 一致？执行单元是否夹带了未说明的顺手改动？

- **影响范围：**影响会扩散到多大范围？例如，是独立视图，还是共享组件库？是否涉及身份认证、权限或数据库模式等敏感区域？

- **验证情况：**是否通过计算机操作、端到端测试和单元测试验证了行为？

- **回滚成本：**这是容易撤回的“双向门”，例如简单地回退提交或使用功能开关；还是难以逆转的“单向门”，例如破坏性的数据库模式变更，或损坏持久化状态？

- **错误检测：**如果生产环境出错，监控或日志能否收到报告？还是错误会被悄悄吞掉？

这个技能把各项判断综合成低、中、高风险等级，并指出哪些缺口增加了风险。你可以把这些评估提取为 GitHub 标签、PR 描述条目，或者以 GitHub 评论的形式发布完整报告。

还值得让实现者在创建 PR *之前*运行这个技能。这样，它就有机会提前降低风险，例如补上缺失的错误日志，或收集验证证据，再在交接时附上评估结果。我们在自己的实现提示词中加入了以下内容：

```markdown
Before opening a PR, use skills/merge-risk/SKILL.md to mitigate risk
ahead of PR, if possible. Report the "Impact" and "Rollback cost" as
sectioned headings in the PR, with a **Verdict** matching the risk
for that category, and a brief summary for each.

```

现在，PR 描述除了实现摘要，还包含可视化证据、影响范围和回滚成本。[这里有一个格式清晰的 PR 示例](https://github.com/bholmesdev/hubble.md/pull/322)，涵盖了验证、影响范围和回滚成本。

## 继续建设工厂

希望这篇文章能给你一些思路，帮助你构建一个可以放心让它开始产出 PR 的软件工厂。只要做好 a）结构化工作流、b）人工判断、c）验证，你就具备了所需的工具。

接下来，还有很多事可以做。我们的团队已经开始[对创建 PR 前的不同代码审查方案进行基准测试](https://x.com/zachlloydtweets/status/2118519684387512450?a=zuzOV9GHJqD73jH0CjQ&s=20)，引入拥有独立上下文窗口的调研智能体以提高 token 使用效率，以及添加专门的 macOS 运行环境来测试原生 iOS 应用。

如果你对这些内容感兴趣，可以看看 [Warp Factories](https://www.warp.dev/factories)，并跟着 [Learn 课程](https://www.warp.dev/learn/build-a-self-improving-software-factory/build-your-factory)亲手构建这些工作流。课程比本指南更深入，提供了完整的代码片段和示例，你可以用它们构建自己的工厂。
