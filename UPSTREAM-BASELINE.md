# 上游基线与重看台账

本文件记录 `waa-relax-go` 的三源同步基线、已否决项重看条件、架构暗礁与最近演进简账。升级流程与四问标尺见[升级协议](UPGRADE.md)；日常运行不读本文件。

## <a id="当前来源基线"></a>一、三源与外部案例基线

| 来源 | 血统角色 | 上游仓库与入口 | 当前已验收基线与日期 | 许可 |
| --- | --- | --- | --- | --- |
| **STC** | 融合核心（表达规则、词表与只读检查器方法） | [仓库](https://github.com/daimonia-ai/STC-Simplified-Technical-Chinese)、[入口](https://github.com/daimonia-ai/STC-Simplified-Technical-Chinese/blob/main/SKILL.md) | [`58ceab3ad9edb36c2ae4e1ad548945997b8a785b`](https://github.com/daimonia-ai/STC-Simplified-Technical-Chinese/tree/58ceab3ad9edb36c2ae4e1ad548945997b8a785b)（`v0.8.0`，`2026-12-15T11:11:33Z`） | 规则 CC BY 4.0；代码 MIT |
| **i-have-adhd** | 融合核心（去病理化低负担交互） | [仓库](https://github.com/ayghri/i-have-adhd)、[入口](https://github.com/ayghri/i-have-adhd/blob/main/skills/i-have-adhd/SKILL.md) | [`cac5dd3efd9edbc241056c5059e0d7cf6da89311`](https://github.com/ayghri/i-have-adhd/tree/cac5dd3efd9edbc241056c5059e0d7cf6da89311)（`v0.5.0`，维持原基线） | MIT |
| **`tech-doc-style-chinese`** | 独立协作（技术文档与产品文案专门规则） | [仓库](https://github.com/Fenng/Tech-Doc-Style-Chinese)、[入口](https://github.com/Fenng/Tech-Doc-Style-Chinese/blob/main/SKILL.md) | [`cde3a4725256374dea20f4bc1196bfae5c543893`](https://github.com/Fenng/Tech-Doc-Style-Chinese/tree/cde3a4725256374dea20f4bc1196bfae5c543893)（`v0.4.0`，`2026-12-12T11:01:49Z`） | MIT |
| **外部案例** | 表达行为方法参考 | [LINUX DO 提示词讨论](https://linux.do/t/topic/3129955) | 已提炼信息价值、证据强度与具体状态方法融入规则 | 非独立规则包 |

注：STC 仓库 `benchmarks/` 数据仅覆盖 `v0.4.1` 之前版本，新规则与单次对照均不宣称已证跨模型统计收益。

## <a id="重看表"></a>二、已否决与降级项重看表

每次同步上游时先对照本表。若上游更新未满足“唯一重看条件”，沿用原裁决快速跳过，不重复争论：

| 上游项与来源 | 当前裁决 | 剥离原因（对应四问标尺与红线） | 唯一重看条件 |
| --- | --- | --- | --- |
| **STC `ui-echo.mjs` 与独立标题复述引擎** | 降级留规则（`#w9`） | 原版耦合含指数级 ReDoS 的 `ui-pronouns.mjs` 与 277 行 `jsx.mjs`；实测算法对“标题作主语交代真实规则”的正常卡片高误报，且破坏本仓自检基线 | 上游采用非 bigram 重叠的新范式；在未见中文业务卡片精确率 `≥ 95%`、本仓自检零误报且严格线性 |
| **STC `rules/web-dev-reference.md` 与 `build-*.mjs`、`WEB.md`** | 坚决舍弃 | 违背 SSOT 并引入 21 KB 派生副本与构建同步债，且绑死本包已否决的 `W2`/`W10`；本包已用 `SKILL.md` 三文件微文案快路径更轻解决 | 永不引入派生副本；仅当任务路由本身出现新加载瓶颈时调整路由 |
| **STC 宽口径 `HISTORY` 正则、`new Date()` 与 `--record` 参数** | 改造收窄（85/15 极窄绊线） | 无锚正则在 500 KB 降速 `12.8×`；隐式 `new Date()` 破坏确定性；宽口径对合规、迁移与版本说明高误报；本包改采规则 85% 主导 + 5 条极窄非阻断绊线 15% 保下限 | 仅当发现不依赖墙钟、在 100+ 未见业务负例精确率仍 `≥ 95%` 的新确定性模式时小幅增补 |
| **STC `tools/check/data/*.json` 词表镜像** | 坚决舍弃 | 30.2 KB 冗余派生文件制造同步漂移；本包已用零依赖 `yaml.mjs` 直读 `dictionary/*.yaml` | 永不回退 JSON 镜像 |
| **STC `W2` 禁“我的订单”、`W10`、固定填“无”三段回执** | 坚决舍弃 | 与本包二次开发核心优势冲突（保留清楚固定标签“我的订单”；`C10` 简单任务用自然短句） | 仅当用户主动改变产品表达定位时重看 |
| **STC `init/`、`update/`、`hooks/`、JSON 值与 frontmatter 扫描** | 坚决舍弃 | 后台联网、写缓存、写钩子或扫描机器字面量，直接违背只读离线与保护红线 | 永不引入 |
| **`tech-doc` `lint_copy_rules.py --fix` 原地写盘与 `--strict` 退出码 2** | 坚决舍弃（本包） | 违背本包检查器 100% 只读定位；已在[协作说明](references/tech-doc-compatibility.md)补齐上游脚本写盘安全护栏 | 仅当上游脚本变更写盘参数或退出码时更新协作说明 |
| **`tech-doc` `T004`/`T005`（全角标点旁空格与重复空格）** | 坚决舍弃 | 与 `extract.mjs` 空格遮罩架构冲突（遮罩行内代码、URL 与占位符后产生多空格，触发高误报） | 仅当 `extract.mjs` 改为非空格占位令牌并实测零误报时重看 |
| **`tech-doc` `T003`/`T006`/`T007`/`T008`/`T010`/`T011`** | 留独立 `tech-doc` | 属深度技术排版、项目偏好分歧项或 `--fix` 专属防误改机制；通用中文仅吸收收紧版 `T009`（汉字紧邻 `...`） | 仅当某条形成无争议通用中文规范且在未见负例精确率 `≥ 95%` 时重看 |
| **i-have-adhd 平台插件、多端扩展、常驻 Hook 与病理标签** | 坚决舍弃 | 违背去病理化与纯 Markdown 平台无关单包定位 | 仅当核心 `SKILL.md` 新增去病理化交互机制时重评 |

## 三、本仓防重踩的五条架构暗礁

1. **`extract.mjs` 空格遮罩陷阱**：`protectLiterals` 用等长空格遮罩行内代码、URL 与占位符。因此不得直接扫 `T004`/`T005`，且 `T009` 须用 `[ \t]?` 而非 `[ \t]*` 防穿透遮罩空格。
2. **纯英文记录标题丢弃陷阱**：`extract.mjs` 仅输出含汉字的段，纯英文 `## Changelog` 与 `## Usage` 不会进入 `segments`；章节豁免必须由 `extract.mjs` 的单调 `{ level, text }` 标题栈透出，且置于注释、`✗`、引用与缩进代码块跳过分支之后。
3. **自测过拟合与 85/15 漂移陷阱**：正则改动不得只看自建用例；须经未见业务负例与本仓全量文档自检。来历检查默认为 `warning`（退出码 `0` 非阻断），仅在显式启用 `--anti-echo` 且存在待复核项时纳入退出码 `1` 门禁；不得静默改宽去限制模型。
4. **词表反编造改写禁覆盖**：本仓 `avoid.yaml` 含 3 处、`recommended.yaml` 含 13 处反编造与产品事实克制改写；同步 STC 词表时不得用上游原文覆盖。
5. **维护文件与运行参考语义隔离**：`references/` 专放 4 份运行时参考；协议、基线台账与词表契约分别落在 `UPGRADE.md`、`UPSTREAM-BASELINE.md` 与 `dictionary/SCHEMA.md`，不得混回运行目录或逆向依赖根目录。

## 四、来源能力落点与近期演进简账

| 来源能力 | 本包落点 |
| --- | --- |
| STC 任务路由、核对与微文案快路径 | [SKILL.md](SKILL.md)（含一键上游升级路由与纯短微文案 3 文件快路径） |
| STC 通用与场景规则 | `rules/` 共 58 条（G23、C10、D8、W9、I8），`#g3` 含 5 步裁决、`#g20` 含来历沉积 |
| STC 改写审阅与 `tech-doc` 自然中文通用精华 | [编辑工作流](references/editing-workflow.md)（五模式、去 AI 味保口吻、禁出 AI 概率、`#semantic-check`）与[文档规则](rules/for-document.md#d4) |
| STC 词表与语体唯一信源 | `dictionary/*.yaml` 共 93 条唯一信源（契约见[词表规范](dictionary/SCHEMA.md)） |
| i-have-adhd 去病理化交互 | [交互规则](references/interaction.md)（R5、A10、AX6、P6）与[启停边界](references/activation-and-scope.md) |
| 独立 `tech-doc` 协作与安全护栏 | [协作说明](references/tech-doc-compatibility.md)（5 独立参考、5 域回退与写盘红线） |
| 只读离线检查器 | `tools/check/src/` 8 份无环源码模块（直读 YAML、`topicHeading`、85/15 极窄来历绊线、汉字紧邻省略号、`register.mjs`） |

### 滚动演进简账（保留最近 5 轮）

- **`2026-12-16`（STC `v0.8.0` + `tech-doc v0.4.0` + Clean Code 模块化）**：合入 `G20` 来历与 `I5` 分层、`natural-chinese.md` 三项通用精华；新增纯短 UI 微文案快路径、一键上游升级路由与 6 态协议。维护层三拆为 `UPGRADE.md`、`UPSTREAM-BASELINE.md` 与 `dictionary/SCHEMA.md`（全仓 41 文件）。检查器零新增源码文件合入 `topicHeading`、单调标题栈、85/15 极窄非阻断来历绊线与收紧版 `T009`，同步 `lint_copy_rules.py --fix` 写盘安全红线。
- **`10851cb`（架构精简与单源重构）**：移除 JSON 词表镜像与冗余文档，新增零依赖 `yaml.mjs` 直读 YAML（`recommended.yaml` 懒加载）；`#g3` 收口 5 步词表裁决；修复 HTML 属性 ReDoS、URL 吞正文、JSX 提取与正则缓存，精简全仓规则与参考。
- **STC `v0.7.1` (`014c9350`) + i-have-adhd `v0.5.0` (`cac5dd3e`) + `tech-doc v0.3.2` (`b119d01c`) 同步**：新增 `G23` 语体、`register.yaml` 与 `register.mjs`、升级 `W9` 三档分流、移植 `asciiQuotePairs` 与界面回声候选、统一独立 `tech-doc-style-chinese` 协作口径。
