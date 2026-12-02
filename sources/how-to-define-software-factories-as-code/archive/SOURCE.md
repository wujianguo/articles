# 来源与版本说明

- 原题：How to define software factories as code
- 作者：[Zach Lloyd（@zachlloydtweets）](https://x.com/zachlloydtweets)
- 原始帖子：https://x.com/zachlloydtweets/status/2127823010287563127
- X Article：https://x.com/i/article/2127818674778124288
- 发布时间：2026-12-01 17:51:53Z（2026-12-02 01:51:53 Asia/Shanghai）
- 正文获取接口：https://api.fxtwitter.com/zachlloydtweets/status/2127823010287563127
- 本机归档日期：2026-12-02（Asia/Shanghai）

## 中英版本

以下路径相对本文件所在目录：

- [英文原稿](How-to-define-software-factories-as-code.md)：按接口返回的完整 Article 内容块顺序归档，保留正文、链接、格式、图片插入位置和 YAML。封面和来源元信息置于正文前；这是 Markdown 归档，并非 X 网页快照。
- [简体中文译本](How-to-define-software-factories-as-code.zh-CN.md)：使用 studio 的 baoyu-translate 1.117.3，按 normal 模式完成分析、提示词组装与翻译。采用工作区项目偏好 zh-CN / normal / technical audience / technical style，并读取内置英中词表。专门术语首次出现保留英文。
- 英文稿保留原文用词 `jev-style`，以及 “a benchmark has explicit stages” 中的 `benchmark`；中文相应保留，并为后者加了简短译注，未擅自修正作者原文。
- YAML 代码块在中英两版中逐字保留原始接口字符串，包括缩进、英文值和空行。
- 三张图为两版共用的下载原图，仅翻译 Markdown 图片说明，不翻译、不重绘、不叠加中文、不重新编码图片。
- 两版正文均保留可点击的原始 Warp 链接：https://demo.warp.dev、https://warp.dev/factories、https://docs.warp.dev/factories/blueprints/。

## 图片来源

所有图片均从 `pbs.twimg.com` 按 `?name=orig` 下载，保存为原始 JPEG 字节。尺寸以原始接口元数据及本机解码检查相互核对。

| 用途 | 本地文件 | 原图下载地址 | 像素尺寸 |
| --- | --- | --- | --- |
| 封面 | [images/cover.jpg](images/cover.jpg) | https://pbs.twimg.com/media/HYeILIgWQAAbRLG.jpg?name=orig | 3840×1536 |
| 文内图 1 | [images/01-factory-stages.jpg](images/01-factory-stages.jpg) | https://pbs.twimg.com/media/HYeIkf9WYAAq8md.jpg?name=orig | 1999×588 |
| 文内图 2 | [images/02-live-blueprint.jpg](images/02-live-blueprint.jpg) | https://pbs.twimg.com/media/HYeImWCW4AEccSz.jpg?name=orig | 1999×1125 |

原始文内图片说明：

1. A simple 4 stage software factory with transitions between triage, spec, and implementation.
2. Live blueprint of work flowing through the factory, with a queue of work items at the “triage” stage.

## 轻量图片语言检查

已目视检查三张图，以下图内仍含英文，按本任务要求保留，仅列出：

- ![封面：如何用代码定义软件工厂](images/cover.jpg)：英文标题 “Introducing Factory Blueprints: a new format to define software”。
- ![一个简单的四阶段软件工厂](images/01-factory-stages.jpg)：英文流程标签，包括 triage、spec、implement、pull request。
- ![工厂工作流转的实时蓝图](images/02-live-blueprint.jpg)：英文界面和流程标签，包括 Overview、Stages、triage、design-exploration 等。

## 文件完整性

下载完成时记录的 SHA-256（交付前再次核对未变）：

| 文件 | SHA-256 |
| --- | --- |
| How-to-define-software-factories-as-code.md | `8d32678ce5bc1e405963161742c73ef6ba623135e2ea2e1cebb33a57e268ca4d` |
| images/01-factory-stages.jpg | `6d0babe66e18483b1dedb6135b2f00672c6761ce76ddfc733bb2893f946f93bd` |
| images/02-live-blueprint.jpg | `a254ee6325b902c75579fdc46f4e38a6e8b42c0992414611b4da5cb298a7727b` |
| images/cover.jpg | `2d84541b0eb0e9811489aaed6f7e5f655341ddcf1e64224251c15b60845af6d4` |

本任务仅在本机保存文件，未暂存、未提交、未推送、未上传；未联系其他 bot。过程文件和原始接口响应放在任务 `logs/`，不作为交付正文。
