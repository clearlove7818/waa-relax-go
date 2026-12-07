# waa-relax-go

中文表达与低负担交互技能。用于撰写、改写、摘要、校对和审阅中文，也用于统一术语、整理任务回执和拆解操作步骤。调整表达时保留事实与完整解释，不改动代码、命令等机器字面量。

`waa-relax-go` 负责通用中文表达与交互，独立的 `tech-doc-style-chinese` 补充技术文档与产品文案的专门规则。

仓库地址：[clearlove7818/waa-relax-go](https://github.com/clearlove7818/waa-relax-go)。

## 目录导览

| 内容 | 入口 |
| --- | --- |
| 技能入口、执行顺序与全局硬边界 | [SKILL.md](SKILL.md) |
| 58 条中文规则（`G1–G23`、`C1–C10`、`D1–D8`、`W1–W9`、`I1–I8`） | [通用](rules/for-all.md)、[对话](rules/for-chat.md)、[文档](rules/for-document.md)、[界面](rules/for-web-dev.md)、[指令](rules/for-instruction-writing.md) |
| 93 条词表（51 不推荐、29 推荐、10 语体、3 模板，派生 JSON 90 条） | [词表指南](dictionary/README.md) |
| 低负担交互与发出前检查 | [交互规则](references/interaction.md) |
| 启停边界、编辑工作流与独立技术文档协作 | [启停边界](references/activation-and-scope.md)、[编辑工作流](references/editing-workflow.md)、[tech-doc 协作](references/tech-doc-compatibility.md) |
| 可选只读检查器（无第三方运行依赖） | [工具说明](tools/README.md) |

任务从 `SKILL.md` 进入并按需读取规则：简单问答只用入口原则；编辑材料再读通用规则、词表和对应场景；多步指导或恢复上下文再读交互规则。完整审计走独立路径，覆盖全部 58 条规则与 4 份词表。

## 使用与停止

直接向能读取本目录的宿主提出中文表达需求，例如：

```text
用 waa-relax-go 改这段中文，保留数字、条件、否定和原意：……
```

也可以直接说“说清楚一点”“别绕，直接说重点”“拆成我能照做的步骤”或“别让我记前文”。普通请求只在当前任务和追问内生效；加上“只这条”会收窄到当前回复。

需要整个会话跨主题持续时，明确说：

```text
启用 relax go 模式，接下来都按这个方式。
```

停止时说“停止 relax go”“关闭这个表达模式”，或在模式控制语境中说 `normal mode`。模式只在当前会话生效，引文不会改变模式。详细边界见 [启停与任务边界](references/activation-and-scope.md)。

## 安装

获取完整的 `waa-relax-go/` 目录并放进宿主技能目录，不建议只复制单个 `SKILL.md`。

1. 确认宿主技能目录；已有同名目录时先核对内容，避免覆盖既有改动。
2. 复制完整目录，保留规则、词表、参考文件、工具和许可。
3. 让宿主读取 `SKILL.md`，并用一段实际中文测试效果。

本技能采用平台无关的纯 Markdown 与相对路径，无需安装、启用或读取 STC、i-have-adhd 即可独立运行。只有可选检查器需要 Node.js。

## 与 tech-doc 配合

涉及技术文档、产品介绍、API 说明、操作手册或界面文案时，按宿主发现机制读取独立的 `tech-doc-style-chinese`。技术成品遵循专门规则，周围对话遵循 `waa-relax-go`。独立技能不可读取时，如实说明未复核的专门项并按本技能继续。

普通中文默认使用弯引号“”，技术成品默认使用直角引号；用户要求、项目约定和固定引文优先。运行检查器时用 `--style relax-go` 或 `--style tech-doc` 匹配成品，并用 `--quotes` 表达项目约定。分工细节见 [协作说明](references/tech-doc-compatibility.md)。

## 可选检查器

在包含本目录的位置试跑：

```sh
printf '%s\n' '点击「保存」。像素对齐。' | node waa-relax-go/tools/check.mjs --style tech-doc --json
```

该示例中错误数为 `0`，“对齐”保留为技术语境警告供人工确认。检查器只读，支持文件、目录与标准输入，支持四种场景、三种输出格式以及 Anti-Echo 冗余复核。完整参数与限制见 [工具说明](tools/README.md)。

已验证环境为 macOS、Node.js 26.14.0；源码运行门槛为 Node.js 18+，其他版本兼容性未验证。缺少 Node.js 时可直接按规则人工复核。

## 维护与验证范围

本仓库基于 STC 二次开发并独立维护。同步上游变化或吸收新案例的流程、基线与取舍见 [升级维护指南](UPGRADE.md)（[STC 上游同步约定](UPGRADE.md#stc-上游同步约定)、[当前来源记录](UPGRADE.md#当前来源记录)）。

检查器回归测试只验证参数、输入保护、文本提取和报告等程序行为，不证明模型表达质量。实际写作收益须在目标宿主和真实任务中对照判断。

## 致谢与许可

感谢 Daimonia 的 STC、Ayoub Ghriss 的 i-have-adhd，以及 Fenng 的 `tech-doc-style-chinese`。

规则、词表、中文文档与派生 JSON 采用 [CC BY 4.0](LICENSE)，原创入口与适配代码采用 [MIT](LICENSE-CODE)。第三方来源与改编说明见 [第三方许可](THIRD_PARTY_NOTICES.md)。
