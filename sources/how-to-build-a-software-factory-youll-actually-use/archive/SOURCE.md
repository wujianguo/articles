# 来源与归档说明

- 作者：Ben Holmes（[@BHolmesDev](https://x.com/BHolmesDev)）
- 原标题：How to build a software factory you'll actually use
- 文章：[X Article](https://x.com/i/article/2125313266192887808)
- 原帖：https://x.com/BHolmesDev/status/2125351601431089418
- 发布时间：2026-11-24 22:11:23 UTC；2026-11-25 06:11:23 Asia/Shanghai。
- 正文及结构化媒体信息来源：https://api.fxtwitter.com/bholmesdev/status/2125351601431089418
- 下载与翻译日期：2026-12-02（Asia/Shanghai）。
- 英文原稿：[How-to-build-a-software-factory-youll-actually-use.md](How-to-build-a-software-factory-youll-actually-use.md)
- 简体中文译本：[How-to-build-a-software-factory-youll-actually-use.zh-CN.md](How-to-build-a-software-factory-youll-actually-use.zh-CN.md)

## 正文与翻译

英文稿根据上述接口的 Article 内容重建为 Markdown：98 个内容块按原顺序转写，空块省略；保留全部文字、链接、强调、标题、引用、列表、6 个代码块及媒体位置。封面位于正文前。接口的 Markdown 实体原样成为围栏代码块。部分源格式范围包含末尾空格，转写时仅将对应强调标记移到空格前以使 Markdown 正确渲染，文字未改。视频使用本地 HTML video 标签，并提供可直接打开的 MP4 和预览图相对链接。

中文稿使用 studio 的 baoyu-translate 技能（1.117.3）normal 模式：读取现有项目偏好与内置英中词表 → 内容分析 → 组装翻译提示 → 完整翻译。目标语言 zh-CN，受众和风格均为 technical。调用技能 `scripts/main.ts`，单块统计 3264 词，未达到 4000 词分块阈值；按单文件翻译处理。代码块内的英文、YAML、Markdown、命令、标识符和路径均保留原文。正文外链 URL 保持原值，图片和视频链接改用本目录共用的本地相对路径。

本目录只收录 Ben Holmes 这一篇，未与其他文章混放。项目偏好未修改；不提交、不推送、不上传、不发送外部消息。

## 下载媒体

以下 7 张文章图片均从指定 pbs.twimg.com 原图地址加 `?name=orig` 直接下载。另保留视频预览图。未翻译图内或视频内文字，未重绘、叠字、调整像素或重新编码。下列 SHA-256 在下载后记录，可用于核验文件未被改写。

| 本地文件（相对本目录） | 尺寸 / 时长 | 下载来源 | SHA-256 |
| --- | --- | --- | --- |
| [images/cover.jpg](images/cover.jpg) | 3840×1536 | [原始媒体 URL](https://pbs.twimg.com/media/HX7BKEsXYAAPOjd.jpg?name=orig) | `6fa112332c737913906812e87ebaaa674651af922648aa7d498eaa23d03172fa` |
| [images/figure-01.jpg](images/figure-01.jpg) | 1934×1452 | [原始媒体 URL](https://pbs.twimg.com/media/HX6iE_QW0AEe8Z8.jpg?name=orig) | `59335fd823195cdf9c83a4d693ddbfac9b6ba0d0d4a99c0d8278cb238c3151da` |
| [images/figure-02.jpg](images/figure-02.jpg) | 2048×1295 | [原始媒体 URL](https://pbs.twimg.com/media/HX6iIYMWUAAohCh.jpg?name=orig) | `14e43c9679a4768f634c87407e3e8ecc8a702b5d4ec8a5ada551d4f672d782dd` |
| [images/figure-03.jpg](images/figure-03.jpg) | 2048×1260 | [原始媒体 URL](https://pbs.twimg.com/media/HX6iPMgWsAEj3-s.jpg?name=orig) | `82a1be2d7c663319492e2152722342ad553a6c5dcd5c4237c6b0a145d386a989` |
| [images/figure-04.png](images/figure-04.png) | 792×596 | [原始媒体 URL](https://pbs.twimg.com/media/HX6iTShW8AAEAe_.png?name=orig) | `8667f7aab94fe420009ee5aeb4f0bdfcbf78b92e90288b2167a8a1484f160714` |
| [images/figure-05.jpg](images/figure-05.jpg) | 1036×1010 | [原始媒体 URL](https://pbs.twimg.com/media/HX6ibmGXkAABkuH.jpg?name=orig) | `f3a404a0c4a01e84a2cd2f2df72c3ba3863677771dacec9d9f910646dd4db45b` |
| [images/figure-06.jpg](images/figure-06.jpg) | 1614×614 | [原始媒体 URL](https://pbs.twimg.com/media/HX6j57fWEAA3FjH.jpg?name=orig) | `15a6ef3a6916118301b50df4702474ee4a8f31b4444624cd1729d2fa26f77a54` |
| [media/slide-out-menu.mp4](media/slide-out-menu.mp4) | 558×720；容器时长 12.733333 秒；接口标称 12.675 秒 | [原始媒体 URL](https://video.twimg.com/amplify_video/2125316974808801280/vid/avc1/558x720/ZVsY7yIPQwZDHhXs.mp4?tag=29) | `0f8cd4f56a18460199e125894a573b779f9f71db59e78ed806f5de08b80804d6` |
| [images/video-preview.jpg](images/video-preview.jpg) | 558×720 | [原始媒体 URL](https://pbs.twimg.com/amplify_video_thumb/2125316974808801280/img/XwYiJGcqXmEBjcKc.jpg?name=orig) | `3835eecd02ab092a44a0ec01aa46f215490070bdff3e5b94e320ca758a100e3d` |

视频选取接口列出的最高码率 MP4：2,176,000 bit/s、558×720（另有 950,000 bit/s、480×618 和 632,000 bit/s、320×412）。下载文件为 H.264 MP4，完整解码无错误；容器时长约 12.7 秒。接口另有 HLS 播放列表，本次按要求下载最高码率 MP4。预览图为 558×720。

## 轻量媒体语言检查（仅列出，不本地化）

- ![封面](images/cover.jpg)：保留英文标题和蓝图文字。
- ![软件工厂流程图](images/figure-01.jpg)：保留英文阶段名和界面文字。
- ![单个 issue 运行记录](images/figure-02.jpg)：保留英文界面和运行记录。
- ![十个 issue 运行结果](images/figure-03.jpg)：保留英文任务标题和状态文字。
- ![未经分诊或规格说明的实现](images/figure-04.png)：保留英文文件名和界面提示。
- ![遵循规格说明的实现](images/figure-05.jpg)：保留英文 macOS 菜单项与文件名。
- ![PR 视觉证据](images/figure-06.jpg)：保留英文说明与界面文字。
- ![视频预览](images/video-preview.jpg)：保留英文应用内容。
- [演示视频](media/slide-out-menu.mp4)：保留英文应用内容、文件名与界面。

## 本机过程证据

以下路径以工作区根为基准，均为本任务日志，仅本机：

- `bots/studio/tasks/2026-12-02-bholmes-software-factory/logs/fxtwitter-source.json`：原始接口响应。
- `bots/studio/tasks/2026-12-02-bholmes-software-factory/logs/media-manifest.json`：媒体 URL、尺寸、字节数及下载后哈希。
- `bots/studio/tasks/2026-12-02-bholmes-software-factory/logs/baoyu-translate/`：normal 模式分析、翻译提示及技能生成的源块。
- `bots/studio/tasks/2026-12-02-bholmes-software-factory/logs/self-check.json`：最终路径、链接、代码、尺寸和完整性检查。
- `bots/studio/tasks/2026-12-02-bholmes-software-factory/logs/video-ffprobe.json`：视频流与容器信息。
- `bots/studio/tasks/2026-12-02-bholmes-software-factory/logs/media-contact-sheet.jpg`、`video-contact-sheet.jpg`：只用于本机目检的缩略预览；未替换文章原件。
