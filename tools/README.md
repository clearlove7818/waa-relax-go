# 可选只读检查器

本工具只读检查选定材料，输出引号约定、用词语境、语体（G23）与界面冗余（Anti-Echo）的审阅依据。工具不包含安装、更新、联网、钩子或文件改写功能。通用边界见[全局硬边界](../SKILL.md#全局硬边界)。

## 运行环境与降级边界

检查器要求 `Node.js 18+`，无第三方运行依赖；低于该版本时报错并退出（返回码 2）。当前已实测环境为 `Node.js 26.14.0（macOS）`，其他版本与操作系统尚未验证。

无法运行 Node 或命令行工具时，按规则人工复核并说明检查器未运行。遇到权限拒绝时如实披露，不绕过限制。

## 调用方式与参数

在技能目录所在位置运行（路径按本机实际目录替换）：

```sh
node waa-relax-go/tools/check.mjs --help
node waa-relax-go/tools/check.mjs 文档.md --profile for-document --style relax-go
node waa-relax-go/tools/check.mjs 技术说明.md --profile for-document --style tech-doc --quotes corner --format markdown
printf '%s\n' '点击「保存」。像素对齐。' | node waa-relax-go/tools/check.mjs --style tech-doc --json
```

| 参数 | 说明 |
| --- | --- |
| 路径 | 一个或多个文件或目录；省略时读取标准输入。空输入或目录无可查文件返回 2。 |
| `--profile` | `for-chat`、`for-document`、`for-web-dev`、`for-instruction-writing`。 |
| `--style` | `relax-go` 默认弯引号；`tech-doc` 默认直角引号并给出技术语境提示。 |
| `--quotes` | `auto` 随风格选择；`curly` 弯引号；`corner` 直角引号；`preserve` 保留两类引号。 |
| `--format` | `text` 可读报告（默认）或 `markdown`。 |
| `--json` | 输出结构化报告，包含风格、引号约定、位置、规则编号、提取范围与计数，优先于 `--format`。 |
| `--max-errors` | 非负安全整数；需修改项超过阈值时返回 1，默认 0。 |
| `--no-warnings` | 隐藏待确认提示；计数保留，未复核的 Anti-Echo 项仍返回 1。 |
| `--anti-echo` | 存在未复核的 G20 疑点时返回 1。 |
| `--review-decisions` | 读取已授权的 Anti-Echo 复核文件；必须与 `--anti-echo` 同用。 |
| `--` | 其后参数一律按路径处理，可传入以 `-` 开头的文件名。 |

不指定 `--profile` 时，按文件名推断：`AGENTS.md`、`CLAUDE.md`、`SKILL.md` 用 `for-instruction-writing`；代码与模板文件用 `for-web-dev`；其余用 `for-document`。

### 路径与只读安全

重复路径按绝对路径去重。输入文件、复核文件或父目录经过符号链接时直接拒绝（包括被后续 `..` 抵消的链接段）；目录遍历跳过符号链接、非普通文件（如命名管道）、隐藏目录以及 `node_modules`、`dist`、`build`、`out`、`coverage`、`vendor`、`target`。路径校验与读取并非原子操作，只对可信且稳定的本地目录使用。

## 检查政策

退出码约定：`0` 表示未超错误阈值且无待复核项；`1` 表示超过错误阈值或存在未复核的 Anti-Echo 项；`2` 表示参数错误、输入无效或运行失败。

| 规则 | 级别与行为 |
| --- | --- |
| G3 至 G7 及场景限定词表 | 全部为待确认提示，结合语境判断，不自动替换。`I1` 规则中的“不要”已收窄，不误报“不要求”“不要紧”。 |
| G12 | 超过 40 字给待确认提示，不是截断上限。 |
| G17 | 与选定 `curly` 或 `corner` 约定不同的中文引号判为需修改；`preserve` 不判错。英文直引号按行左右配对并识别英寸符号（如 `12"`），仅在配对内含中文时给待确认提示。 |
| G19 | 中文与英文或数字之间缺少空格，给待确认提示。 |
| G20 | 标记括号排除说明、交付自证、制作取舍及界面标签。`for-web-dev` 另查三类界面回声：操作提示、指位置的话、写给内部的话（对应 W9 三档）。启用 `--anti-echo` 后，未复核项返回 1。 |
| G23 | 标记正式文档与对客材料里的口语词、俚语和比喻说法，始终为待确认，不影响退出码，也不阻塞 `--anti-echo`。 |
| C3 | 对话中的感叹号判为需修改；固定引用和用户指定语气优先。 |
| D1、W1、W2、I2 | 人称指代、称呼混用与混合强度均给待确认提示，以语境与项目约定为准。 |

### 语体检查（G23）范围与代理局限

| 场景与文件类型 | 检查范围 |
| --- | --- |
| `for-document`（Markdown、HTML、纯文本与显式指定的代码文件） | 口语、俚语、比喻 |
| `for-web-dev` 的 Markdown、HTML、纯文本（对客方案、分享页、官网正文） | 口语、俚语、比喻 |
| `for-web-dev` 的脚本与组件代码（`.ts`、`.tsx`、`.js`、`.jsx`、`.vue` 等） | 仅俚语、比喻 |
| `for-chat`、`for-instruction-writing` 及所有 `.json` 文件 | 不检查 |

同一行内成对弯引号、直角引号及含中文的英文双引号不触发 G23；`register.yaml` 中 `except` 列出的标准复合词不触发；同一位置重叠命中时只报较长词（例如“多少钱”不重复报“钱”）。

按文件类型区分正文与界面存在两项局限：HTML 中的按钮文案会按正文检查，确属界面口语可保留；写在 `.tsx` 或 `.vue` 中的对客长正文默认只查俚语与比喻，如需查口语词须另加 `--profile for-document`。

### 与独立技术文档工具的分工

`--style tech-doc` 只负责直角引号约定与技术语境用词提示，不替代独立技能 `tech-doc-style-chinese` 的专门检查。错词、专名大小写、AI 术语、行内代码与链接留白、单数称呼由独立技能的 `lint_copy_rules.py` 与人工审阅处理。独立技能的 `unwrap_md_paragraphs.py` 默认原地改写文件，在只读审阅或校对模式下必须显式加 `--check` 或 `--stdout`。详细分工见[技术文档协作说明](../references/tech-doc-compatibility.md)。

<a id="anti-echo"></a>
## Anti-Echo 内容绑定

运行 `--anti-echo --json` 获取待复核项的位置、原文与 64 位十六进制 `id`：

```sh
node waa-relax-go/tools/check.mjs 文档.md --anti-echo --json
```

无用说明直接删除后重查。必要边界（如税费范围、不可逆后果或无障碍前提）可保留。任务已授权维护审稿记录时，把当前报告的 `id` 与具体理由写入复核文件：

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

```sh
node waa-relax-go/tools/check.mjs 文档.md --anti-echo --review-decisions 审稿决定.json
```

每个 `id` 绑定规范化路径、完整文件 SHA-256、行号、列号、原句和触发文字。文件发生任意改动或移动路径后，旧记录自动失效并重新返回 1。复核文件格式错误、非字符串 `id`、空理由、重复 `id` 或版本号不为 1 时返回 2。工具只核对绑定与非空理由，不判定理由是否充分。报告包含绝对路径，请勿向外部无授权传输。

## 提取与保护限制

Markdown 跳过围栏代码、缩进代码、行内代码、URL、链接目标、引用块、frontmatter（支持 `---` 与 `...` 结束）、HTML 注释、含 `✗` 的反例行，以及 `stc-disable-next-line` 注释的下一行。完整 HTML 标签的属性定界引号不触发 G17 直引号提示，属性内的中文文案与嵌套直引号照常检查。直接指定的 `.json` 文件标记为 `protected-json`，键值一律保持原样且不验证 JSON 语法。

代码字符串与 JSX 采用轻量词法扫描，遮罩简单路径、URL、模板插值与转义。扫描器不是完整语法树解析器，也不是页面渲染器。标题复述解析（`ui-echo` 与 `jsx`）暂不内置。复杂拼接、动态国际化、真实排版与标题复述，仍须结合渲染结果按 W8、W9 人工复核。

## 回归验证

在仓库根目录运行，无需安装第三方包：

```sh
node --test tools/test/*.test.mjs
```

当前测试套件共 35 项测试（涵盖 `cli.test.mjs`、`protection.test.mjs`、`anti-echo.test.mjs`、`dictionary.test.mjs`、`register.test.mjs`），在 `Node.js 26.14.0（macOS）` 下实测全绿（`pass 35`、`fail 0`、`skipped 0`）。测试覆盖四个方面：

- 入口与安全：参数校验、空输入、目录范围、符号链接与命名管道保护。
- 保护与引号：双风格四种引号、直引号左右配对与英寸符号、HTML 与 frontmatter 边界、“不要”收窄。
- 冗余与语体：界面回声三类正反例、Anti-Echo 绑定失效、G23 语体分级与 JSON 保护。
- 词表一致：3 组词表 YAML 与派生 JSON 的逐字段、逐顺序一致校验。

测试样例写入系统临时目录并在结束后自动清理；Windows 环境跳过命名管道用例。快速烟雾验证示例：

```sh
printf '%s\n' '<img alt="进行检查">' '支持 "AI" 和 "API"。' '正文说"保存"。' | node tools/check.mjs --json
```

预期返回码为 0：第 1 行保留 G4 待确认、无 G17；第 2 行无 G17；第 3 行给出 `"保存"` 的 G17 待确认提示。

检查器源码位于 `tools/check/src/`，运行数据位于 `tools/check/data/`，测试位于 `tools/test/`。HTML 属性引号遮罩、直引号配对、语体检查与界面回声规则改编自 STC 检查器。代码沿用 [STC MIT 许可](../licenses/STC-MIT.txt)与[第三方声明](../THIRD_PARTY_NOTICES.md)。
