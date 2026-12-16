# 可选只读检查器

本工具只读离线检查选定材料，直接读取 `dictionary/*.yaml`（受控语法见[词表规范](../dictionary/SCHEMA.md)）。输出引号约定、用词语境、语体（G23）与界面或来历冗余（Anti-Echo）的审阅依据。工具无安装、更新、联网、钩子、墙钟依赖或写文件功能；通用边界见[全局硬边界](../SKILL.md#全局硬边界)。

## 运行环境与降级

要求 `Node.js 18+`，零第三方运行依赖；低版本报错并退出（返回码 2）。无法运行 Node 或命令行时，按规则人工复核并说明未运行；遇到权限拒绝如实披露，不绕过限制。

## 调用方式与参数

在仓库根目录运行（异地调用时替换 `tools/check.mjs` 路径）：

```sh
node tools/check.mjs --help
node tools/check.mjs README.md --profile for-document --style relax-go
node tools/check.mjs README.md --profile for-document --style tech-doc --quotes preserve --format markdown
printf '%s\n' '点击「保存」。像素对齐。' | node tools/check.mjs --style tech-doc --json
```

| 参数 | 说明 |
| --- | --- |
| 路径 | 一个或多个文件或目录；省略时读标准输入。空输入或目录无可查文件返回 2。 |
| `--profile` | `for-chat`、`for-document`、`for-web-dev`、`for-instruction-writing`。 |
| `--style` | `relax-go` 默认弯引号；`tech-doc` 默认直角引号并给技术语境提示。 |
| `--quotes` | `auto` 随风格；`curly` 弯引号；`corner` 直角引号；`preserve` 留两类引号。 |
| `--format` | `text`（默认）或 `markdown`。 |
| `--json` | 输出结构化报告，含风格、引号、位置、规则、提取范围与计数，优先于 `--format`。 |
| `--max-errors` | 非负安全整数；错误超过阈值返回 1，默认 0。 |
| `--no-warnings` | 隐藏待确认提示；保留计数，未复核 Anti-Echo 仍返回 1。 |
| `--anti-echo` | 存在未复核的 G20 疑点时返回 1。 |
| `--review-decisions` | 读取已授权 Anti-Echo 复核文件；须与 `--anti-echo` 同用。 |
| `--` | 其后参数一律按路径处理，支持 `-` 开头文件名。 |
| `--help` / `-h` | 显示帮助并退出（返回码 0）。 |

未指定 `--profile` 时按文件名推断：`AGENTS.md`、`CLAUDE.md`、`SKILL.md` 用 `for-instruction-writing`；代码与模板文件用 `for-web-dev`；其余用 `for-document`。

### 路径与只读安全

重复路径按绝对路径去重。输入文件、复核文件或父目录经符号链接时直接拒绝（含被后续 `..` 抵消的链接段）。目录遍历跳过符号链接、非普通文件（如 FIFO）、隐藏目录以及 `node_modules`、`dist`、`build`、`out`、`coverage`、`vendor`、`target`。路径校验与读取非原子操作，只对可信稳定目录使用。

## 检查政策与退出码

退出码：`0` 通过；`1` 超错误阈值或有待复核 Anti-Echo；`2` 参数、输入、复核文件或运行错误。

| 规则 | 级别与行为 |
| --- | --- |
| G3 至 G7 及场景词表 | 全部为待确认提示，结合语境判断，不自动替换；`I1` 排除“不要求”“不要紧”，且“不应该”仅报“不应”。`for-document` 下 Markdown 主题标题末尾为“优化/提升/改善”配“评估/计划/方案/指南/手册”且无效果修饰语时豁免 `G5`。 |
| G12 | 超过 40 字给待确认提示，非截断上限。 |
| G17 | 违背 `curly` 或 `corner` 约定判错误；`preserve` 不判错。英文直引号按行左右配对并识别英寸符号（如 `12"`），仅配对内含中文时提示。汉字紧邻英文三点省略号（`...`）给待确认提示，建议核对改用 `……`（跳过引号、代码、路径与表格占位）。 |
| G19 | 中文与英文、数字之间缺空格给待确认提示。 |
| G20 | 标括号排除、交付自证与制作取舍；`for-web-dev` 另查操作提示、指位置、内部说明三类界面回声（对应 W9 三档，排除“下午 3 点”等时间词）。`for-document` 与 `for-instruction-writing` 另设 85/15 极窄来历下限提示（严格 `warning` 非阻断，仅查显式沿革、会议或日期拍板与明确旧改新）。自动豁免记录类文件名及中英文变更章节（如 `## 变更记录`、`## Changelog`），并在同级或更高级标题（如 `## Usage`）复位；文案显式让位于语境判断，零 `new Date()` 依赖。`--anti-echo` 下未复核项返回 1。 |
| G23 | 标正式文档与对客材料里的口语、俚语、比喻（含 Markdown HTML 属性），始终为非阻塞提示。 |
| C3 | 对话感叹号判错误（跳过 Markdown 图片 `!`）；固定引文与指定语气优先。 |
| D1、W1、W2、I2 | 人称、称呼混用（排除“迷你”）与混合强度均为待确认提示，以语境和项目约定为准。 |

### 语体检查（G23）范围与局限

| 场景与文件类型 | 检查范围 |
| --- | --- |
| `for-document`（Markdown、HTML、纯文本与显式指定代码） | 口语、俚语、比喻 |
| `for-web-dev` 的 Markdown、HTML、纯文本（对客方案、分享页、官网正文） | 口语、俚语、比喻 |
| `for-web-dev` 的脚本与组件代码（`.ts`、`.tsx`、`.js`、`.jsx`、`.vue` 等） | 仅俚语、比喻 |
| `for-chat`、`for-instruction-writing` 及所有 `.json` 文件 | 不检查 |

同行成对弯引号、直角引号与含中文英文双引号豁免 G23；`register.yaml` 的 `except` 复合词豁免；重叠命中只报较长词。按文件类型分档有两项局限：HTML 按钮按正文检查，确属界面口语可保留；写在 `.tsx` 或 `.vue` 中的对客长正文默认只查俚语和比喻，查口语须加 `--profile for-document`。

`--style tech-doc` 仅切换直角引号错误与技术语境提示，不替代独立 `tech-doc-style-chinese` 专门检查与脚本。获授权运行上游脚本时，`lint_copy_rules.py --fix` 与 `unwrap_md_paragraphs.py` 均会原地写回文件，只读预览分别须用 `--fix --diff` 与 `--check` 或 `--stdout`；详细分工与写盘红线见[技术文档协作说明](../references/tech-doc-compatibility.md)。

## <a id="anti-echo"></a>Anti-Echo 内容绑定

运行 `node tools/check.mjs <文件> --anti-echo --json` 获取待复核项位置、原文与 64 位小写十六进制 `id`。无用说明删后重查；确属必要边界（如税费、不可逆后果或无障碍前提）且获授权维护记录时，写入复核文件后加 `--review-decisions <文件>` 重查：

```json
{
  "version": 1,
  "decisions": [
    {
      "id": "从当前报告复制的完整 64 位小写十六进制 id",
      "decision": "keep",
      "reason": "报价不含税，删去范围会让客户按含税总价安排预算。"
    }
  ]
}
```

每个 `id` 绑定规范化路径、完整文件 SHA-256、行号、列号、原句和触发文字；文件改动或移路径后旧记录立即失效并返回 1。复核文件格式错误、非字符串 `id`、空理由、重复 `id` 或版本非 1 时返回 2。工具不判断理由是否充分；报告含绝对路径，勿无授权外传。

## 提取与保护边界

Markdown 跳过围栏代码（反引号与波浪线）、普通缩进代码（列表内 4 空格嵌套列表照常检查）、行内代码（含嵌套反引号）、URL、链接目标、图片感叹号、`[ref]:` 引用定义、引用块、frontmatter（`---` 与 `...`）、HTML 注释、含 `✗` 反例行及 `stc-disable-next-line` 下一行。HTML 标签属性定界引号不触发 G17，属性内中文与嵌套引号照查。直接指定的 `.json` 标为 `protected-json`，键值原样且不验语法。

代码字符串与 JSX 采用轻量词法扫描：跳过 `//`、`/* */` 与 `<!-- -->` 注释及禁用指令，遮罩路径、URL、插值与转义，识别 HTML 实体；不解析 JS 正则字面量，不替代 AST 或页面渲染器，不含 `ui-echo` 或 `jsx` 标题复述解析。复杂拼接、动态文案与真实排版仍须结合渲染按 W8、W9 人工复核。

## 源码布局与回归验证

源码位于 `tools/check/src/`（含 `yaml.mjs` 直读 `dictionary/*.yaml`，`recommended.yaml` 按需懒加载）；单测位于 `tools/test/`，覆盖安全、保护、Anti-Echo、词表与语体。在仓库根目录运行：

```sh
node --test tools/test/*.test.mjs
printf '%s\n' '<img alt="进行检查">' '支持 "AI" 和 "API"。' '正文说"保存"。' | node tools/check.mjs --json
```

测试样例写入系统临时目录并自动清理；Windows 跳过 FIFO 用例。烟雾命令返回 0：第 1 行仅报 G4、第 2 行无问题、第 3 行报 G17 `"保存"`。

检查器核心扫描与语体、界面回声规则改编自 STC 检查器，沿用 [STC MIT 许可](../licenses/STC-MIT.txt)与[第三方声明](../THIRD_PARTY_NOTICES.md)。
