# 如何用代码定义软件工厂

作者：[Zach Lloyd（@zachlloydtweets）](https://x.com/zachlloydtweets)

发布时间：2026-12-01 17:51:53Z（2026-12-02 01:51:53，Asia/Shanghai）

原文：https://x.com/i/article/2127818674778124288

帖子：https://x.com/zachlloydtweets/status/2127823010287563127

![封面：如何用代码定义软件工厂](/articles/media/how-to-define-software-factories-as-code/2d84541b0eb0e981.jpg)

工厂工程中比较棘手的一件事，是设计合适的工作流，让工作在工厂中流转，并不断迭代这套流程。一个极端是定义一张严格遵循“如果这样，就那样”的流程图，让工作依次经过分诊（triage）、规格编写（spec）、实现、审查等环节。另一个极端则是认为所有工作都应该动态编排，不受固定流程约束，由智能体运用自身智能推动工作。

在 [Warp Factories](https://warp.dev/factories) 中，我们看到了这两种方式各自的优点和不足，因此决定引入介于两者之间的[工厂蓝图（Factory Blueprints）](https://docs.warp.dev/factories/blueprints/)概念。蓝图表面上像一张工作流程图，实际却灵活得多。它用代码定义开展工作的各个“阶段”（stage，例如分诊、规格编写、设计、审查等）、阶段间流转（transition）的“规则”，以及明确的“人工关卡”（human gate），以便在阶段内或阶段之间的适当时机让人参与。

与确定性流程图的严格方式类似，工厂工程师可以用正式结构声明工厂的工作流。这样就能描述诸如“大型项目必须有一个设计阶段，产出 Figma 设计稿”，或“涉及数据库模式的变更，必须先由基础设施团队成员审查规格文档”这样的要求。

需要注意，这些是由智能体解释执行的语义规则，与 Zapier 等工具中的机械式触发器和动作不同。在工厂蓝图中，触发器和动作默认都是智能体化的（agentic），最终都会归结为一条智能体提示词。（我们是否也会加入更具确定性的触发器和动作，还有待决定；但智能体化的方式强大得多。）

## 蓝图如何工作

具体来说，工厂蓝图的 YAML 模式包含以下部分：

- **阶段：** 智能体在工厂某个工位上具体开展什么工作，例如代码审查如何进行、分诊是什么样的。

- **流转：** 何时从一个阶段进入另一个阶段，使用 jev 风格的分类规则定义，例如“问题简单且没有歧义时，从分诊直接进入实现”。

- **关卡（gate）：** 何时必须暂停并等待外部批准，例如等待一位人类同事批准；同样用语义来定义。

![一个简单的四阶段软件工厂，展示分诊、规格编写与实现之间的流转。](/articles/media/how-to-define-software-factories-as-code/6d0babe66e18483b.jpg)

```yaml
stages:
  triage:
    prompt: 'Research and assess the scope of the task...'
    worker: builder-agent
    to:
      - stage: spec
        when: A spec is needed, or the requester asked for one.
      - stage: implement
        when: This is a well-defined change, no spec needed.
      - stage: handoff
        when: For simple or unclear asks, respond directly.
  spec:
    prompt: 'Work with the requester to draft a spec document...'
    worker: builder-agent
    to:
      - stage: implement
        when: The requester approved the spec.
      - stage: spec
        when: The requester gave feedback on the spec. Keep revising.
  implement:
    worker: builder-agent
    prompt: 'Implement the ask, using the spec document if one is provided...'
    to: handoff
  handoff:
    prompt: Respond with the result and any relevant pull requests or artifacts.
    worker: foreman-agent
    to: end

```

无论工作从哪里进入工厂——Slack、Jira、MCP、自动化流程等——工头智能体（foreman agent）都会依据蓝图引导工作。不过，有一点很重要：如果工头认为下一步最好采取蓝图之外的行动，它可以自由运用自身智能，做出它认为最合适的选择。

实际使用中，这通常发生在提交给工厂的任务提示词包含明确指令时，例如：“这项任务我想跳过分诊，直接在主仓库之外搭一个简单原型。”我们有意为这类情形保留灵活性。这意味着，如果你偏好纯动态编排，也可以使用“空”蓝图：在这一退化情形下，它就相当于一个纯动态编排器。

另外，我们明确**不会**把阶段建模为子智能体。我们有意将工作流与工作的运行位置、使用的模型解耦；沙箱和模型由另一个称为“执行单元”（worker）的对象定义。这意味着，你可以在同一个上下文窗口中执行多个阶段，也可以选择把它们分配给不同的子智能体。两种方式各有利弊，值得用基准测试在你自己的环境中验证。

此外，即使基准测试（benchmark）设有明确阶段，也不妨碍智能体自行决定在某个阶段内使用子智能体。（**译注：此处原文用词为 benchmark。**）阶段本身描述的是智能体应该完成什么工作。如果负责该阶段的智能体认为工作可以并行，而且最好由子智能体完成，它就可以自行按需启动子智能体。例如，负责实现阶段的智能体可能决定并行开发客户端和服务端，无须显式定义子阶段。总体而言，这套机制非常灵活，也便于定制。

## 为什么需要蓝图

你可能会问：为什么要引入蓝图这样的结构，而不直接用一系列技能和提示词来描述工厂工作流？起初我们确实采用了后者，但这带来了几个问题。

首先，仅靠提示词，很难理解工厂各工作阶段如何相互配合。没有对流程的正式描述，你就得阅读大段提示词，设法拼出工作如何流转。调整流程也很困难：你需要从不同文字段落中找到流程定义，它们甚至可能分散在不同的技能文件里，再以一致的方式一并修改。

第二个问题是，使用工厂的人希望知道流程运行得怎么样。他们需要吞吐量和瓶颈指标，也需要实时查看工作进度，从而调优工厂、提高效率。他们希望通过人工关卡控制敏感变更，也希望能够系统地衡量和测试不同的显式流程。

为流程增加一层语法结构，解决了这些问题。我们可以把工厂工作流可视化，让它更容易理解和迭代；也能准确展示哪些工厂任务处于哪个阶段、工作在哪些地方积压等情况。与完全依赖提示词相比，这更容易确保流程一致、清晰。最后，它还允许定义明确的介入点，让智能体知道何时该请人参与，无论是在阶段流转时，还是在阶段内部。

还有一项即将推出的能力：创建“基础”蓝图模板，以便跨团队、跨组织共享编程智能体工作流。平台团队可以根据已经发现的最佳实践定义基础工作流，再由各团队按具体项目需要扩展。这让平台团队能够在整个组织推广模型、智能体运行框架（harness）、技能等方面的最佳实践，并随着模型和上下文的变化持续更新。

![工厂工作流转的实时蓝图，“分诊”阶段中有一组排队等待处理的工作项。](/articles/media/how-to-define-software-factories-as-code/a254ee6325b902c7.jpg)

你可以[探索我们的演示工厂](https://demo.warp.dev)，了解蓝图如何配置，以及它如何与指标看板、基准测试和自我改进相连接。

蓝图现已在 [Warp Factories](https://warp.dev/factories) 中提供。如果你有兴趣在开放、灵活的基础设施上构建并运营自己的软件工厂，拥有至少 10 名工程师的团队可以获得专属协助，以及用于起步的免费 Factories 额度。
