# 上游基线与演进台账
<!-- doc-vibe-map
角色与主权：演进台账；唯一维护三源精确基线哈希、已否决项重看表、六条防重踩架构暗礁与全仓滚动演进记录；全局运行基线同步 README.md#baseline，升级六态流程归属 UPGRADE.md。
结构与冷热：独立台账冷层（按规范豁免产品上半区）；顶部标明仅作审计参考，现行规则以主文档为准。
维护自检：写前重读磁盘最新稿；倒序同源 Upsert；本文件零 <a id>；长外链沉底；纯结果自包含且本地定制词条与暗礁零静默丢失。
-->

仅供 Agent 与现场审计查阅，现行规则以主文档为准；全局状态与 [全局基线](README.md#baseline) 同步，升级流程见 [升级协议](UPGRADE.md)。日常写作与交互运行不读本文件。

## 当前来源基线

| 来源 | 血统角色 | 上游仓库与入口 | 当前已验收基线与日期 | 许可 |
| --- | --- | --- | --- | --- |
| **STC** | 融合核心（表达规则、词表与只读检查器方法） | [STC 仓库][stc-repo]、[入口][stc-entry] | [`58ceab3ad9edb36c2ae4e1ad548945997b8a785b`][stc-sha]（`v0.8.0`，`2026-12-15T11:11:33Z`） | 规则 CC BY 4.0；代码 MIT |
| **i-have-adhd** | 融合核心（去病理化低负担交互） | [i-have-adhd 仓库][adhd-repo]、[入口][adhd-entry] | [`cac5dd3efd9edbc241056c5059e0d7cf6da89311`][adhd-sha]（`v0.5.0`，维持原基线） | MIT |
| **`tech-doc-style-chinese`** | 独立协作（技术文档与产品文案专门规则） | [tech-doc 仓库][td-repo]、[入口][td-entry] | [`cde3a4725256374dea20f4bc1196bfae5c543893`][td-sha]（`v0.4.0`，`2026-12-12T11:01:49Z`） | MIT |
| **外部案例** | 表达行为方法参考 | [LINUX DO 提示词讨论][linuxdo] | 已提炼信息价值、证据强度与具体状态方法融入规则 | 非独立规则包 |

说明：STC 仓库 `benchmarks/` 数据仅覆盖 `v0.4.1` 之前版本，新规则与单次对照均不宣称已证跨模型统计收益。

## 已否决与降级项重看表

每次同步上游前先对照本表；未满足唯一重看条件时沿用原裁决快速跳过：

| 上游项与来源 | 当前裁决 | 剥离原因 | 唯一重看条件 |
| --- | --- | --- | --- |
| **STC `ui-echo.mjs` 与独立标题复述引擎** | 降级留规则（`#w9`） | 原版耦合指数级 ReDoS 与 277 行 `jsx.mjs`，对正常业务卡片高误报且破坏本仓自检基线 | 上游采用非 bigram 重叠新范式，未见卡片精确率 `>= 95%`、本仓自检零误报且严格线性 |
| **STC `rules/web-dev-reference.md` 与 `build-*.mjs`、`WEB.md`** | 坚决舍弃 | 违背 SSOT 并引入 21 KB 派生副本与构建同步债；本包已用起草免读 YAML 与 `--jit` 更轻解决 | 永不引入派生副本；仅当任务路由出现新加载瓶颈时调整路由 |
| **STC 宽口径 `HISTORY` 正则、`new Date()` 与 `--record`** | 改造收窄（85/15 极窄绊线） | 无锚正则在 500 KB 降速 `12.8x`，隐式 `new Date()` 破坏确定性，宽口径高误报；本包采规则 85% + 极窄非阻断绊线 15% | 仅当发现零墙钟且在 100+ 未见负例精确率 `>= 95%` 的新确定性模式时小幅增补 |
| **STC `tools/check/data/*.json` 词表镜像** | 坚决舍弃 | 30.2 KB 冗余派生文件制造同步漂移；本包由零依赖 `yaml.mjs` 直读 `dictionary/*.yaml` | 永不回退 JSON 镜像 |
| **STC `W2` 禁我的订单、`W10`、固定填无三段回执** | 坚决舍弃 | 与本包保留清楚固定标签及 `C10` 简单任务自然短句优势冲突 | 仅当用户主动改变产品表达定位时重看 |
| **STC `init/`、`update/`、`hooks/`、JSON 值与 frontmatter 扫描** | 坚决舍弃 | 后台联网、写缓存、写钩子或扫描机器字面量，直接违背只读离线与保护红线 | 永不引入 |
| **`tech-doc` `lint_copy_rules.py --fix` 原地写盘与 `--strict` 退出码 2** | 坚决舍弃（本包） | 违背本包检查器 100% 只读定位；已在 [协作说明](references/tech-doc-compatibility.md) 写明上游脚本写盘安全护栏 | 仅当上游脚本变更写盘参数、覆盖范围或退出码时更新协作说明 |
| **`tech-doc` `T004`/`T005`（全角标点旁空格与重复空格）** | 坚决舍弃 | 与 `extract.mjs` 空格遮罩架构冲突，遮罩后多空格触发高误报 | 仅当 `extract.mjs` 改为非空格占位令牌并实测零误报时重看 |
| **`tech-doc` `T003`/`T006`/`T007`/`T008`/`T010`/`T011`** | 留独立 `tech-doc` | 属深度技术排版或 `--fix` 专属机制；通用中文仅吸收收紧版 `T009` | 仅当某条形成无争议通用中文规范且未见负例精确率 `>= 95%` 时重看 |
| **i-have-adhd 平台插件、多端扩展、常驻 Hook 与病理标签** | 坚决舍弃 | 违背去病理化与纯 Markdown 平台无关单包定位 | 仅当核心入口新增去病理化交互机制时重评 |

## 防重踩架构暗礁

1. **`extract.mjs` 空格遮罩陷阱**：`protectLiterals` 用等长空格遮罩行内代码、URL 与占位符。因此不得直接扫 `T004`/`T005`，`T009` 须用 `[ \t]?` 防穿透遮罩空格；而 `G20` 指针豁免与 `isTopicHeading` 对象识别必须读取等长未遮罩的 `segment.rawText`。
2. **纯英文记录标题丢弃陷阱**：`extract.mjs` 仅输出含汉字的段，纯英文 `## Changelog` 与 `## Usage` 不会进入 `segments`；章节豁免必须由 `extract.mjs` 的单调 `{ level, text }` 标题栈透出，且置于注释、反例行、引用与缩进代码块跳过分支之后。
3. **自测过拟合与 85/15 漂移陷阱**：正则改动须经未见业务负例与全仓 16 份 Markdown 自检。来历检查默认 `warning`（退出码 `0`），仅在显式 `--anti-echo` 且存在待复核项时纳入退出码 `1` 门禁；不得静默改宽去限制模型。
4. **词表本地定制禁覆盖（精确清单 `4 + 1` 与 `19`）**：同步 STC 词表不得以原文覆盖本仓反编造与作用域改写。`avoid.yaml` 含 **4 处**本地定制（`我们`、`建议 / 最好 / 尽量`、`优化 / 提升 / 改善`、`出错 / 异常`），另 `大家` 去比喻例句由单测锁死。`recommended.yaml` 含 **19 处**本地定制（`删除`、`移除`、`清空`、`保存`、`提交`、`发布`、`取消`、`撤销`、`关闭`、`启用`、`停用`、`导入`、`同步`、`刷新`、`更新`、`失败`、`警告`、`注意`、`说明`）。
5. **维护文件与运行参考语义隔离**：`references/` 固定放 4 份运行时参考；协议、基线台账与词表契约分落 `UPGRADE.md`、`UPSTREAM-BASELINE.md` 与 `dictionary/SCHEMA.md`，不得混回运行目录或逆向依赖根目录。
6. **7 元组指纹、`Segment` 契约与 `--jit` 非侵入红线**：`antiEchoFingerprint` 固定 7 元组 SHA-256（`[normPath, contentHash, issue.field ?? '', line, col, context ?? match, match]`，`issue.kind` 永不入哈希）；`Segment.rawText` 与 `Segment.text` 必须等长 UTF-16；`--jit` 仅附加去重词表与动作辨析提示，绝不改动 `issues[]`、计数或 `0 / 1 / 2` 退出码。

## 来源能力落点与演进台账

本节先列现役能力落点与自动验证入口，文末附倒序滚动演进台账。

| 来源能力 | 本包现役落点 | 自动化验证入口 |
| --- | --- | --- |
| 任务路由、一屏决策与 JIT 流程 | [SKILL.md](SKILL.md)、[对话规则](rules/for-chat.md#c5) | `golden-eval.test.mjs` |
| 58 条通用与场景表达规则 | `rules/` 5 份（`G23`、`C10`、`D8`、`W9`、`I8`） | `golden-eval.test.mjs` 与 `I1/I2` 自检 |
| 改写审阅与自然中文去 AI 味 | [编辑工作流](references/editing-workflow.md) 与 [文档规则](rules/for-document.md#d4) | `golden-eval.test.mjs` |
| 93 条词表唯一信源与按需 JIT 投喂 | `dictionary/*.yaml`、[词表规范](dictionary/SCHEMA.md)、`advice.mjs` | `dictionary.test.mjs` 与 `cli.test.mjs` |
| 去病理化低负担交互与 7 行常驻微契约 | [交互规则](references/interaction.md) 与 [启停边界](references/activation-and-scope.md) | `golden-eval.test.mjs` |
| 独立 `tech-doc` 协作与写盘护栏 | [协作说明](references/tech-doc-compatibility.md) | `golden-eval.test.mjs` |
| 零依赖只读离线检查器与 6 套回归门禁 | `tools/check/src/` 8 模块、`tools/test/` 7 文件、[工具说明](tools/README.md) | `node --test tools/test/*.test.mjs` |

### 演进台账（倒序，保留最近 5 轮）

| 日期 | 代码锚点 | 变更意图、改动与成因 | 现役红线与当批未验边界 |
| --- | --- | --- | --- |
| `2026-12-24` | `PR #3`（合入 `main`，基于 `7885010`） | 实跑缺口收口（42 文件不变）。① macOS 放行系统根别名 `/tmp` 与 `/var` 规范至 `/private/*`，严拦 `..` 越界与用户软链。② 新增 `--stdin-filename` 支持未落盘 `.tsx` 等代码零写盘检查。③ 补齐对话单遍 `--register interface` 指引与无 `.git` 安装副本 `S0` 至 `S4` 升级护栏 | 守住 12 项旧参数与 `for-chat` 缺省零回退、`cli.mjs` 单导出与 7 元组指纹；非 `darwin` 平台逻辑未在 Linux 或 Windows 实机运行 |
| `2026-12-24` | `PR #2`（合入 `main`，基于 `3e3ce7f`） | 架构级增量重构至 **42 文件**。① 交付一屏决策层、`--jit` 与 `--register`、7 行常驻微契约、`golden-eval.test.mjs` 12 题门禁。② 清零 11 项阻断：线性 `asciiQuotePairs`、恢复 `.js` JSX、修多行禁用指令、CommonMark 围栏、行内扫描与正则、校准 `G20` 与 CLI、`yaml.mjs` 严检与 `advice.mjs` 去死码。③ 三份维护活文档纳入 `doc-vibe-map` 基线 | 守住 7 元组指纹、10 项 CLI 兼容、`protected-json` 与 42 文件边界；未验多模型长周期统计收益与外部 `tech-doc` 脚本实机运行 |
| `2026-12-16` | `main@3e3ce7f` | 加固 `G20` 来历与 `TSX`/注释提取、收紧 `T009` 与 `SKILL.md` 路由 | 保持 `85/15` 默认非阻断与 `0` 误报基线 |
| `2026-12-16` | `main@9b8b176` | 同步 STC `v0.8.0` 与 `tech-doc v0.4.0`，维护层三拆为 `UPGRADE.md`、`UPSTREAM-BASELINE.md`、`dictionary/SCHEMA.md`（41 文件），合入 `topicHeading`、单调标题栈、极窄来历绊线与 `T009` | 守住维护层与运行参考目录隔离（Reef #5） |
| `2026-12-16` | `main@10851cb` | 移除 JSON 词表镜像，引入零依赖 `yaml.mjs` 直读 YAML 与懒加载 `recommended.yaml`；修复 HTML 属性 ReDoS 与 URL 吞正文 | 永不回退 JSON 镜像 |

[stc-repo]: https://github.com/daimonia-ai/STC-Simplified-Technical-Chinese
[stc-entry]: https://github.com/daimonia-ai/STC-Simplified-Technical-Chinese/blob/main/SKILL.md
[stc-sha]: https://github.com/daimonia-ai/STC-Simplified-Technical-Chinese/tree/58ceab3ad9edb36c2ae4e1ad548945997b8a785b
[adhd-repo]: https://github.com/ayghri/i-have-adhd
[adhd-entry]: https://github.com/ayghri/i-have-adhd/blob/main/skills/i-have-adhd/SKILL.md
[adhd-sha]: https://github.com/ayghri/i-have-adhd/tree/cac5dd3efd9edbc241056c5059e0d7cf6da89311
[td-repo]: https://github.com/Fenng/Tech-Doc-Style-Chinese
[td-entry]: https://github.com/Fenng/Tech-Doc-Style-Chinese/blob/main/SKILL.md
[td-sha]: https://github.com/Fenng/Tech-Doc-Style-Chinese/tree/cde3a4725256374dea20f4bc1196bfae5c543893
[linuxdo]: https://linux.do/t/topic/3129955
