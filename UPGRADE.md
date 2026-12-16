# relax go 升级维护指南

当 STC、i-have-adhd 或 `tech-doc-style-chinese` 更新，或发现值得借鉴的新案例时，按本指南评估并升级 `waa-relax-go`。本指南供维护者和升级 Agent 使用，日常运行从 [SKILL.md](SKILL.md) 进入。读取本指南不授予修改文件、委派、安装或远端写入权限。

快速启动提示示例：

```text
读取 UPGRADE.md，比较指定来源与当前 relax go，吸收有价值的变化并完成本地重构与验证。
来源：<上游链接、本地副本或新案例正文>
本次只修改当前仓库；不替换已安装技能，不提交、不推送。
```

## 一、基线与来源

`waa-relax-go` 以 STC 为中文表达基线，吸收 i-have-adhd 低负担交互与外部案例，重构为单包自足规则；独立 `tech-doc-style-chinese` 补充技术文档与产品文案专门规则。

| 来源 | 上游入口 | 主要职责 |
| --- | --- | --- |
| STC | [仓库](https://github.com/daimonia-ai/STC-Simplified-Technical-Chinese)、[技能入口](https://github.com/daimonia-ai/STC-Simplified-Technical-Chinese/blob/main/SKILL.md) | 通用表达、场景规则、词表与检查器方法 |
| i-have-adhd | [仓库](https://github.com/ayghri/i-have-adhd)、[技能入口](https://github.com/ayghri/i-have-adhd/blob/main/skills/i-have-adhd/SKILL.md) | 明确起点、多步操作、状态恢复与低负担交互 |
| `tech-doc-style-chinese` | [仓库](https://github.com/Fenng/Tech-Doc-Style-Chinese)、[技能入口](https://github.com/Fenng/Tech-Doc-Style-Chinese/blob/main/SKILL.md) | 独立技术文档与产品文案规则，见[协作说明](references/tech-doc-compatibility.md) |
| 外部新材料 | 用户指定的提示词、文章或案例 | 待验证的表达或交互做法 |

### <a id="stc-上游同步约定"></a>STC 上游同步约定

`waa-relax-go` 按基于 STC 二次开发的项目维护。跟进或同步 STC 时，须枚举当前基线到目标提交的全部变化；逐项决定直接合入、改造合入或舍弃并写明理由。维护说明和测评证据也属上游变化；无需改动的运行文件保持原样。二次开发形成的低负担交互、按分支读取、灵活回执与独立 `tech-doc` 协作能力须完整保留。

全部差异处理并验收后才推进基线；尚有待处理项时，只把目标提交记为已核对来源。验证随改动选择，以实际输出判断收益，不借同步默认扩建评测平台。

### 调用与依赖边界

日常运行只启用 `waa-relax-go` 与独立 `tech-doc-style-chinese`，不启用 STC 或 i-have-adhd。采用规则须整理成包内正文，不用“遵循 STC”“参见 i-have-adhd”或上游编号替代。日常路径不依赖外部目录或网页；维护阶段保留许可署名，不把维护读取带入运行路径。独立 `tech-doc` 不可用时按[协作说明](references/tech-doc-compatibility.md)披露缺口，不回退启用 STC 或 i-have-adhd。上游引用使用固定提交链接，包内使用相对路径；本地副本须核对真实提交版本。

### <a id="当前来源记录"></a>当前来源记录

- **STC 同步基线**：[`014c9350cc1b7d824f2d359f737f6147dc7075aa`](https://github.com/daimonia-ai/STC-Simplified-Technical-Chinese/tree/014c9350cc1b7d824f2d359f737f6147dc7075aa)（`v0.7.1` 及后续 2 次文档提交）。区间内 29 次提交已完成取舍与验证：新增 `G23` 语体、`register.yaml` 与 `register.mjs`，增强 `G21`；升级 `W9` 说明句三档，移植 `asciiQuotePairs` 与界面回声候选。舍弃 `update/notice.mjs`、`jsx.mjs`、`WEB.md`、`.cross-review/`、安装与 Hook 写入及 JSON 值扫描；`ui-echo.mjs` 暂缓观察，待实测中文标题误报率后再定。上游 `benchmarks/` 仅覆盖 v0.4.1 之前，新规则不宣称已证跨模型统计收益。
- **i-have-adhd 吸收来源**：[`cac5dd3efd9edbc241056c5059e0d7cf6da89311`](https://github.com/ayghri/i-have-adhd/tree/cac5dd3efd9edbc241056c5059e0d7cf6da89311)（`v0.5.0` 及后续 1 次 CI 提交）。较旧基线 `1ecea1993b` 前进 68 次提交但核心 `SKILL.md` 未变；舍弃平台插件、多端扩展与常驻 Hook。
- **`tech-doc-style-chinese` 兼容核验**：[`b119d01c9bb7cd132b3c62fafdff34227c4410d1`](https://github.com/Fenng/Tech-Doc-Style-Chinese/tree/b119d01c9bb7cd132b3c62fafdff34227c4410d1)（`v0.3.2` 及后续 2 次提交）。保持独立，标识统一为小写 `tech-doc-style-chinese`，分工与脚本安全边界见[协作说明](references/tech-doc-compatibility.md)。
- **外部案例参考**：[LINUX DO 提示词讨论](https://linux.do/t/topic/3129955)的信息价值、证据强度与具体状态方法已融入规则；单次对照与词频不作效果证据。
- **架构精简与单源升级记录**：移除旧词表镜像与独立词表说明，新增零依赖 `tools/check/src/yaml.mjs` 直读 `dictionary/*.yaml`（`recommended.yaml` 懒加载）；5 步词表裁决并入 `rules/for-all.md#g3`，YAML 维护契约收口至本指南；精简入口、规则与参考消除跨文件重复；检查器修复 HTML 属性 ReDoS、URL 与路径吞正文、代码与 JSX 边界提取，并加入词表正则合并与编译缓存。

| 来源能力 | 本包落点与取舍 |
| --- | --- |
| STC 任务分流与核对 | `SKILL.md`；轻入口、纯校对分流、获准 CLI 预筛护栏与完整审计全路径 |
| STC 通用与场景规则 | `rules/` 共 58 条（G23、C10、D8、W9、I8），`#g3` 含 5 步词表裁决 |
| STC 改写与审阅 | `references/editing-workflow.md`（五模式与 `#semantic-check` 七门禁） |
| STC 词表与语体数据 | `dictionary/*.yaml` 共 93 条唯一信源（51 不推荐、29 推荐、10 语体、3 模板） |
| i-have-adhd 交互能力 | `references/interaction.md`（R5、A10、AX6、P6）与 `references/activation-and-scope.md` |
| 帖子表达方法 | G5、G15、G20、C10、D8、入口与编辑工作流 |
| 检查器方法 | 只读离线、`yaml.mjs` 直读 YAML、正则编译缓存、`asciiQuotePairs`、`register.mjs` 与 UI 回声 |

## 二、升级时保持什么

1. **事实与任务完整**：保留条件、否定、范围、频率、判断归属与证据强度，篇幅服务任务。
2. **表达服务读者**：先给答案、安全动作或真实结果，解释按需展开，留句看信息价值。
3. **交互低负担**：真实多步编号，有用节点恢复状态；已授权且 Agent 能完成的工作继续做完。
4. **适用范围明确**：启停循[启停边界](references/activation-and-scope.md)，引文不切模式，不改默认配置。
5. **技术语境准确**：项目术语、机器字面量与固定引文受保护；技术成品循独立 `tech-doc-style-chinese`（分工见[协作说明](references/tech-doc-compatibility.md)）。

来源取舍：STC 重语境与边界，不直接照搬硬禁令或写盘工具；i-have-adhd 只取降负担方法，不做诊断假设、不无据估时、不藏步骤；新案例只提炼机制与适用条件，不叠第二套总则。

## 三、执行升级

### 1. 确认范围并冻结比较对象

读取 `SKILL.md`、`README.md` 及受影响文件，检查 Git 状态并理清既有改动归属；记录本次目标、允许修改目录、安装发布边界与当前提交；将上游来源固定到提交哈希或可复查正文。

### 2. 比较差异并决定取舍

枚举当前基线到目标提交的全部变化（含规则、词表、工具、测试、维护说明与测评证据）。合并同义项后，逐项决定保留现状、吸收、改造吸收、舍弃或待验证，并核对误改风险与收益。

### 3. 统一重构

按任务组织规则，不按来源堆砌；每条要求只留一个权威位置，其他文件用短链接指向；日常读取文件只写现行有效行为，考据与历史集中在本指南与[第三方许可](THIRD_PARTY_NOTICES.md)。

| 内容 | 目标位置 |
| --- | --- |
| 任务分流、读取条件与全局硬边界 | [SKILL.md](SKILL.md) |
| 通用语义、词表裁决（`#g3`）与语体 | [通用规则](rules/for-all.md) |
| 对话、文档、界面与指令场景 | [对话](rules/for-chat.md)、[文档](rules/for-document.md)、[界面](rules/for-web-dev.md)、[指令](rules/for-instruction-writing.md) |
| 写、改、摘、校、审与语义核对 | [编辑工作流](references/editing-workflow.md) |
| 低负担交互与发出前检查 | [交互规则](references/interaction.md) |
| 词表唯一信源与术语模板 | `dictionary/*.yaml`（维护契约见下方第四节） |
| 检查器源码、参数与测试 | `tools/` 与[工具说明](tools/README.md) |

修改时同步更新冲突点、行内锚点、相对链接、计数与公开说明；改动检查器前先写可失败的回归测试，保持只读边界与 Anti-Echo 内容绑定。

### <a id="4-验证候选版本"></a>4. 验证候选版本

分三层独立核实，不互相替代：

- **文件一致性**：入口可达，全仓相对链接与锚点 0 断裂；计数与说明一致，受控 YAML 全量解析通过，许可署名完整，全仓 Markdown 自检 0 错误。
- **程序行为**：运行 `node --test tools/test/*.test.mjs` 全绿，核验只读与边界保护；正反用例须可证伪，空提取不算通过。
- **模型行为**：固定任务、通过条件与不可退化项在当前版与候选版同题对照；记录模型、上下文、读取文件与判定依据，不把字数变短等同质量提高。仅改维护说明或来源记录时不强跑模型对照。

完整重构须覆盖十类回归：简单问答与复杂解释、完整润色与授权摘要、事实与把握程度；冗余与必要边界、成功失败与验证中止、交互与必需动作；书面语体与项目文案、启停引文与完整审计、两技能混合产出，以及无 STC 与 i-have-adhd 独立自足。

### 5. 交付与结束

确认预期收益达成且无事实、权限、完整度或证据强度退化即可结束。报告改动、行为变化、实测证据与残余风险；仓库修改、同步已安装副本、Git 提交和推送分别按授权执行。

## 四、词表结构与受控 YAML 维护契约

`dictionary/` 下 4 份 YAML 是人、Agent 与检查器的**唯一词表信源**（无 JSON 副本）。运行时语境裁决见 [G3](rules/for-all.md#g3)。

| 文件 | 条目数 | 字段契约（必填 / 选填） |
| --- | ---: | --- |
| [avoid.yaml](dictionary/avoid.yaml) | 51 | `avoid`（多写法用 ` / ` 分隔）、`type`（12 类）、`why`、`use`、`examples`（成对 `before`/`after`）；选填 `profiles`（省略表示全部） |
| [recommended.yaml](dictionary/recommended.yaml) | 29 | `word`（唯一）、`pos`、`meaning`（仅约定用法，不覆盖产品事实）、`example`；选填 `not_same_as`（近义词区分）、`profiles` |
| [register.yaml](dictionary/register.yaml) | 10 | `word`（唯一）、`type`（口语、俚语、比喻）、`why`、`use`、`examples`（`before` 必命中、`after` 零命中且不增事实）；选填 `except`（每项须含 `word`） |
| [terms.example.yaml](dictionary/terms.example.yaml) | 3 | `term`、`meaning`、`not`、`en`；仅作结构模板，不当既有术语 |

`avoid.yaml` 12 类含虚动词、程度词、模糊量词、含糊动词、营销词、行话；以及套话、口号句式、翻译腔、冗余、强度词与人称代词。

### `yaml.mjs` 受控语法子集与 Fail-Fast 约束

`tools/check/src/yaml.mjs` 采用零依赖严格解析器，自动剥离首字符 UTF-8 BOM 并兼容 LF 与 CRLF。允许的受控语法：

- 注释（`#` 开头）与空行；
- 条目首行 `- <key>: <value>` 与二级标量 `  <key>: <value>`（键名仅限 `[a-z_]+`）；
- 行内数组 `  <key>: [a, b]`（含空数组 `[]`，不允许空项）；
- 块字段仅支持 `  examples:`（下挂成对 `    - before:` 与 `      after:`）及 `  not_same_as:`（下挂 `    <近义词>: <区别>`）。

不支持多行折行标量（`|`、`>`）、未闭合行内数组、残缺 `examples`（有 `before` 缺 `after`）、其他块字段、非法缩进或深层嵌套；遇任一不合规行立即抛出含 `文件:行号` 的错误，绝不静默跳过。修改任意词表后，运行 `node --test tools/test/dictionary.test.mjs` 与全量单测确认结构、例句与语体回归全通过。

## 五、工作区与交付

仓库只保留现行技能正文、词表、工具、测试、说明、维护指南与许可文件，不堆过程日志，演进靠 Git 追溯。升级后同步更新[当前来源记录](#当前来源记录)、能力落点与[第三方许可](THIRD_PARTY_NOTICES.md)；复核全仓相对链接、固定提交链接与离线独立性，保留第三方署名、许可和免责声明。
