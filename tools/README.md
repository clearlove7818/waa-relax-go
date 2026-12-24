# 可选只读检查器

本工具只读离线检查选定材料，直接读取 `dictionary/*.yaml`（受控语法见[词表规范](../dictionary/SCHEMA.md)）。输出引号约定、用词语境、语体（G23）、界面或来历冗余（Anti-Echo）及按命中投喂的词表辨析（`--jit`）。工具无安装、更新、联网、钩子、墙钟依赖或写文件功能；通用边界见[全局硬边界](../SKILL.md#全局硬边界)。

## 运行环境与降级

要求 `Node.js 18+`，零第三方运行依赖；低版本报错并退出（返回码 2）。无法运行 Node 或命令行时，按规则人工复核并说明未运行；遇到权限拒绝如实披露，不绕过限制。

## 调用方式与参数

在仓库根目录运行（异地调用时替换 `tools/check.mjs` 路径）：

```sh
node tools/check.mjs --help
node tools/check.mjs README.md --profile for-document --style relax-go
node tools/check.mjs README.md --profile for-document --style tech-doc --quotes preserve --format markdown
node tools/check.mjs App.tsx --register formal --jit --json
printf '%s\n' 'export const Card = () => <p>点击这里查看多少钱。</p>;' | node tools/check.mjs --stdin-filename Card.tsx --register formal --jit --json
printf '%s\n' '点击「保存」。像素对齐。' | node tools/check.mjs --style tech-doc --json
```

| 参数 | 说明 |
| --- | --- |
| 路径 | 一个或多个文件或目录；省略时读标准输入。空路径、空输入或目录无可查文件返回 2。 |
| `--stdin-filename` | 经标准输入检查未落盘草稿时指定文件名，用于代码提取与场景推断，免建临时文件。 |
| `--profile` | `for-chat`、`for-document`、`for-web-dev`、`for-instruction-writing`。 |
| `--style` | `relax-go` 默认弯引号；`tech-doc` 默认直角引号并给技术语境提示。 |
| `--quotes` | `auto` 随风格；`curly` 弯引号；`corner` 直角引号；`preserve` 留两类引号。 |
| `--register` | `auto`（默认按场景与扩展名）、`formal`（全查口语、俚语、比喻）、`interface`（仅查俚语、比喻）或 `none`；`.json` 始终保持跳过。 |
| `--jit` | 按实际命中输出去重词表与 `recommended.yaml` 易混动作词辨析；原有 `issues`、计数与退出码保持不变。 |
| `--format` | `text`（默认）或 `markdown`。 |
| `--json` | 输出结构化报告，含风格、引号、位置、规则、提取范围与计数，优先于 `--format`。 |
| `--max-errors` | 非负安全整数；错误超过阈值返回 1，默认 0。 |
| `--no-warnings` | 隐藏待确认提示；保留计数，未复核 Anti-Echo 仍返回 1。 |
| `--anti-echo` | 存在未复核的 G20 疑点时返回 1。 |
| `--review-decisions` | 读取已授权 Anti-Echo 复核文件；须与 `--anti-echo` 同用。 |
| `--` | 其后参数一律按路径处理，支持 `-` 开头文件名，拒绝空路径。 |
| `--help` / `-h` | 显示帮助并退出（返回码 0）。 |

单值选项（如 `--profile`、`--style`、`--quotes`、`--register`、`--stdin-filename`、`--format`、`--max-errors`、`--review-decisions`）重复传入时立即返回 2。未指定 `--profile` 时按文件名推断：`AGENTS.md`、`CLAUDE.md`、`SKILL.md` 用 `for-instruction-writing`；代码与模板文件用 `for-web-dev`；其余用 `for-document`。

### 路径与只读安全

重复路径按绝对路径去重。输入文件、复核文件或父目录经符号链接时直接拒绝（含被后续 `..` 抵消的链接段）。在 macOS（`darwin`）上，根级系统别名 `/tmp` 与 `/var` 会归一化为 `/private/tmp` 与 `/private/var`；跨该别名边界的 `..` 逃逸以及任意用户、文件或目录符号链接仍直接拒绝（返回 2）。目录遍历跳过符号链接、非普通文件（如 FIFO）、隐藏目录以及 `node_modules`、`dist`、`build`、`out`、`coverage`、`vendor`、`target`。空路径参数与纯 NUL 字节输入均直接返回 2。路径校验与读取非原子操作，只对可信稳定目录使用。

## 检查政策与退出码

退出码：`0` 通过；`1` 超错误阈值或有待复核 Anti-Echo；`2` 参数、输入、复核文件或运行错误。

| 规则 | 级别与行为 |
| --- | --- |
| G3 至 G7 及场景词表 | 全部为待确认提示，结合语境判断，不自动替换；`I1` 排除“不要求”“不要紧”，且“不应该”仅报“不应”。`for-document` 主题标题（含 Setext 与代码对象）以“优化/提升/改善”配“评估/计划/方案/指南/手册”且无效果词时豁免 `G5`。 |
| G12 | 超过 40 字给待确认提示，非截断上限。 |
| G17 | 违背 `curly` 或 `corner` 约定判错误；`preserve` 不判错。英文直引号按行单遍线性配对并识别英寸符号（如 `12"`），仅配对内含中文时提示。汉字紧邻英文三点省略号（`...`）给待确认提示，建议核对改用 `……`（跳过引号、代码、路径与表格占位）。 |
| G19 | 中文与英文、数字之间缺空格给待确认提示（连续边界如 `a中b` 两侧均报）。 |
| G20 | 标括号排除、交付自证与制作取舍；`for-web-dev` 另查操作提示、指位置、内部说明三类界面回声（对应 W9 三档，排除“下午 3 点”等时间词）。`for-document` 与 `for-instruction-writing` 另设 85/15 极窄来历下限提示（默认 `warning` 非阻断），按未遮罩原句豁免外部指针（含反引号、路径与 URL）。同时豁免独立记录文件名及中英文变更章节（如 `## 变更记录与说明`、`## Changelog`），并在同级或更高级标题复位；零 `new Date()` 依赖。`--anti-echo` 下未复核项返回 1。 |
| G23 | 标正式文档与对客材料里的口语、俚语、比喻（含 Markdown HTML 属性），始终为非阻塞提示。 |
| C3 | 对话感叹号判错误（跳过 Markdown 图片 `!`）；固定引文与指定语气优先。 |
| D1、W1、W2、I2 | 人称、称呼混用（排除“迷你”）与混合强度均为待确认提示，以语境和项目约定为准。 |

### 语体检查（G23）范围与单次联查

| 场景与文件类型 | 默认检查范围（`--register auto`） |
| --- | --- |
| `for-document`（Markdown、HTML、纯文本与显式指定代码） | 口语、俚语、比喻（`formal`） |
| `for-web-dev` 的 Markdown、HTML、纯文本（对客方案、分享页、官网正文） | 口语、俚语、比喻（`formal`） |
| `for-web-dev` 的脚本与组件代码（`.ts`、`.tsx`、`.js`、`.jsx`、`.mjs`、`.cjs`、`.vue`、`.svelte`、`.astro`） | 仅俚语、比喻（`interface`） |
| `for-chat`、`for-instruction-writing` 及所有 `.json` 文件 | 不检查 |

同行成对弯引号、直角引号与含中文英文双引号豁免 G23；`register.yaml` 的 `except` 复合词豁免；重叠命中只报较长词。按文件类型分档时，HTML 按钮按正文检查，确属界面口语可保留；写在 `.tsx`、`.jsx`、`.vue`、`.svelte`、`.astro`、`.ts`、`.js` 中的对客长正文如需同遍联查界面规则与书面语口语，直接传 `--register formal`（可叠加 `--jit`），不必改用 `--profile for-document`。为保持默认 CLI 兼容，`for-chat` 在 `--register auto` 下继续跳过；对话或审阅草稿可传 `--profile for-chat --register interface --jit`，单遍同查对话规则与俚语比喻并允许日常口语。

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

每个 `id` 绑定路径、完整文件 SHA-256、空字段槽、行号、列号、原句与触发文字（固定 7 元组，`kind` 不入哈希）；文件改动或移路径后旧记录失效并返回 1。复核文件格式错误、非字符串 `id`、空理由、重复 `id` 或版本非 1 时返回 2。工具不判断理由是否充分；报告含绝对路径，勿无授权外传。

## 提取与保护边界

Markdown 按 CommonMark 0–3 空格规则识别围栏代码（反引号与波浪线），并跳过普通缩进代码与 frontmatter（`---` 与 `...`）。行内单遍左到右扫描等长反引号段与 HTML 注释，并跳过 URL、链接目标、图片感叹号、`[ref]:` 定义与引用块。同时跳过以 `✗` 开头的反例行及 `stc-disable-next-line` 下一行。列表内 4 空格嵌套列表照常检查；HTML 标签属性定界引号不触发 G17，属性内中文与嵌套引号照查；入口自动剥离首字符 UTF-8 BOM。直接指定的 `.json` 标为 `protected-json`，键值原样且不验语法。

代码字符串与 JSX 采用轻量词法扫描（`.tsx`、`.jsx`、`.js`、`.mjs`、`.cjs`、`.vue`、`.svelte`、`.astro`、`.html` 均启用 JSX 提取，仅纯 `.ts` 禁用 JSX）。扫描器跳过 `//`、`/* */` 与 `<!-- -->` 注释、单行 JS 正则与多行 JSX 禁用指令，并遮罩路径、URL、插值与转义。工具不替代 AST 或页面渲染器，不含 `ui-echo` 或 `jsx` 标题复述解析。复杂拼接、动态文案与真实排版仍须结合渲染按 W8、W9 人工复核。

## 源码布局与回归验证

源码位于 `tools/check/src/`，共 8 份无环模块：`cli.mjs` 依赖 `core / report / anti-echo / extract`，`core.mjs` 依赖 `advice / anti-echo / extract / register / yaml`，`register.mjs` 依赖 `extract`，零环依赖与零外部依赖（`yaml.mjs` 直读 `dictionary/*.yaml`，`recommended.yaml` 按需懒加载并深冻结）。测试位于 `tools/test/`，共 7 份文件（6 份套件与 `helpers.mjs`）。其中 `golden-eval.test.mjs` 覆盖 42 文件盘点、链接锚点、活文档门禁、自检、500 KB 性能与 12 道母题。在仓库根目录运行：

```sh
node --test tools/test/*.test.mjs
printf '%s\n' '<img alt="进行检查">' '支持 "AI" 和 "API"。' '正文说"保存"。' | node tools/check.mjs --json
```

测试样例写入系统临时目录并自动清理；Windows 跳过 FIFO 用例。烟雾命令返回 0：第 1 行仅报 G4、第 2 行无问题、第 3 行报 G17 `"保存"`。

检查器核心扫描与语体、界面回声规则改编自 STC 检查器，沿用 [STC MIT 许可](../licenses/STC-MIT.txt)与[第三方声明](../THIRD_PARTY_NOTICES.md)。
