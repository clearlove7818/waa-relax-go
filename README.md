# waa-relax-go

中文表达与低负担交互技能。用于撰写、改写、润色、摘要、校对、审阅中文，以及统一术语、整理任务回执和拆解步骤。调整表达时保留事实与完整解释，不改动代码、命令等机器字面量。

`waa-relax-go` 由 STC 与 i-have-adhd 融合重构为单包自足核心，负责通用中文表达与低负担交互；独立 `tech-doc-style-chinese` 负责技术文档与产品文案专门规则。全仓共 41 份活跃文件，地址：[clearlove7818/waa-relax-go](https://github.com/clearlove7818/waa-relax-go)。

## 目录导览

| 层级 | 内容 | 入口 |
| --- | --- | --- |
| 运行入口 | 核心原则、任务路由与全局硬边界 | [SKILL.md](SKILL.md) |
| 表达规则 | 58 条规则（`G1–G23`、`C1–C10`、`D1–D8`、`W1–W9`、`I1–I8`） | [通用](rules/for-all.md)、[对话](rules/for-chat.md)、[文档](rules/for-document.md)、[界面](rules/for-web-dev.md)、[指令](rules/for-instruction-writing.md) |
| 流程与交互 | 4 份运行参考：启停边界、编辑流程、低负担交互、独立协作 | [启停](references/activation-and-scope.md)、[编辑流程](references/editing-workflow.md)、[低负担交互](references/interaction.md)、[tech-doc 协作](references/tech-doc-compatibility.md) |
| 词表信源 | 4 份受控 YAML 唯一信源与就近维护契约（语境裁决见 [G3](rules/for-all.md#g3)） | [不推荐](dictionary/avoid.yaml)、[推荐](dictionary/recommended.yaml)、[语体](dictionary/register.yaml)、[术语模板](dictionary/terms.example.yaml)、[词表规范](dictionary/SCHEMA.md) |
| 只读工具 | 离线零依赖检查器与回归测试（需 Node.js 18+） | [工具说明](tools/README.md) |
| 维护与合规 | 稳定升级协议、三源基线与重看台账、第三方许可 | [升级协议](UPGRADE.md)、[上游基线](UPSTREAM-BASELINE.md)、[第三方许可](THIRD_PARTY_NOTICES.md) |

任务从 `SKILL.md` 进入并按分支按需读取。简单问答只用入口原则；纯短界面微文案起草走三文件快路径；编辑材料按需读规则、流程与词表；完整审计走独立全路径；点名维护升级直达 `UPGRADE.md`。

## 使用与停止

直接向能读取本目录的宿主提出中文表达或低负担交互需求，例如：

```text
用 waa-relax-go 改这段中文，保留数字、条件、否定和原意：……
```

也可直接说“说清楚一点”“别绕，直接说重点”“拆成我能照做的步骤”或“别让我记前文”。普通请求只在当前任务和追问内生效；加上“只这条”收窄到当前回复。需要跨主题持续时，明确说“启用 relax go 模式，接下来都按这个方式”。

停止时说“停止 relax go”“关闭这个表达模式”，或在模式控制语境中说 `normal mode`。模式只在当前会话生效，引文不改变模式，详见[启停边界](references/activation-and-scope.md)。

上游更新评估示例（只读比对并出方案，待拍板后再改仓）：

```text
用 waa-relax-go，上游 STC（或 i-have-adhd、tech-doc-style-chinese）有更新，请核对差异并给出取舍方案。
```

## 安装与协作

将完整 `waa-relax-go/` 目录放进宿主技能目录，不建议只复制 `SKILL.md`。安装前核对同名目录，避免覆盖既有改动。本技能采用平台无关的纯 Markdown 与相对路径，无需安装、启用或读取 STC 或 i-have-adhd 即可独立运行。

涉及技术文档、产品介绍、API 说明、操作排查手册或技术界面文案时，按宿主发现机制读取独立 `tech-doc-style-chinese`。普通中文默认弯引号“”，适用技术成品默认直角引号；用户要求、项目约定与固定引文优先。分工与不可用回退见[协作说明](references/tech-doc-compatibility.md)。

## 检查器与 2 分钟维护速查

检查器只读离线运行，直接解析 `dictionary/*.yaml` 且无第三方依赖（需 Node.js 18+；缺 Node.js 时按规则人工复核）。在仓库根目录试跑：

```sh
printf '%s\n' '点击「保存」。像素对齐。' | node tools/check.mjs --style tech-doc --json
node --test tools/test/*.test.mjs
```

上例错误数为 `0`，“对齐”保留为技术语境警告供人工确认。完整参数与限制见[工具说明](tools/README.md)。检查器测试只验证程序行为，不证明模型表达质量。

| 维护需求 | 修改位置 | 验证命令 |
| --- | --- | --- |
| 调整表达或交互规则 | `SKILL.md`、`rules/*.md` 或 `references/*.md` | `node tools/check.mjs <改动文件> --json` |
| 增改词表词条 | 直接改 `dictionary/*.yaml`（遵守[词表规范](dictionary/SCHEMA.md)） | `node --test tools/test/dictionary.test.mjs` |
| 修改检查器源码 | `tools/check/src/*.mjs` 与 `tools/test/*.test.mjs` | `node --test tools/test/*.test.mjs` |
| 同步上游三源或新案例 | 按[升级协议](UPGRADE.md)核对[上游基线与重看表](UPSTREAM-BASELINE.md#当前来源基线) | 全量单测、文档自检与对照验证 |

## 致谢与许可

感谢 Daimonia 的 STC、Ayoub Ghriss 的 i-have-adhd，以及 Fenng 的 `tech-doc-style-chinese`。

规则、词表与中文文档采用 [CC BY 4.0](LICENSE)，原创入口与适配代码采用 [MIT](LICENSE-CODE)。第三方来源与改编说明见[第三方许可](THIRD_PARTY_NOTICES.md)。
