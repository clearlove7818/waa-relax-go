# 词表结构与受控 YAML 维护契约

`dictionary/` 下 4 份 YAML 是人、Agent 与只读检查器的**唯一词表信源**（无 JSON 副本）。运行时语境裁决见 [G3](../rules/for-all.md#g3)，日常写作与审阅任务不读本文件；仅在增改词表词条或维护 `tools/check/src/yaml.mjs` 时读取。

## 四份词表字段契约

| 文件 | 条目数 | 字段契约（必填与选填） |
| --- | ---: | --- |
| [avoid.yaml](avoid.yaml) | 51 | `avoid`（多写法用 ` / ` 分隔）、`type`（12 类）、`why`、`use`、`examples`（成对 `before` 与 `after`）；选填 `profiles`（省略表示全部） |
| [recommended.yaml](recommended.yaml) | 29 | `word`（唯一）、`pos`、`meaning`（仅约定用法，不覆盖产品事实）、`example`；选填 `not_same_as`（近义词区分）、`profiles` |
| [register.yaml](register.yaml) | 10 | `word`（唯一）、`type`（口语、俚语、比喻）、`why`、`use`、`examples`（`before` 必命中、`after` 零命中且不增事实）；选填 `except`（每项须含 `word`） |
| [terms.example.yaml](terms.example.yaml) | 3 | `term`、`meaning`、`not`、`en`；仅作结构模板，不当既有术语 |

`avoid.yaml` 12 类含虚动词、程度词、模糊量词、含糊动词、营销词、行话；以及套话、口号句式、翻译腔、冗余、强度词与人称代词。

维护 `avoid.yaml`（3 处）与 `recommended.yaml`（13 处）时，须保留既有反编造与产品事实克制改写，不得借上游同步用原文覆盖。

## `yaml.mjs` 受控语法子集与 Fail-Fast 约束

`tools/check/src/yaml.mjs` 采用零依赖严格解析器，自动剥离首字符 UTF-8 BOM 并兼容 LF 与 CRLF。允许的受控语法：

- 注释（`#` 开头）与空行；
- 条目首行 `- <key>: <value>` 与二级标量 `  <key>: <value>`（键名仅限 `[a-z_]+`）；
- 行内数组 `  <key>: [a, b]`（含空数组 `[]`，不允许空项）；
- 块字段仅支持 `  examples:`（下挂成对 `    - before:` 与 `      after:`）及 `  not_same_as:`（下挂 `    <近义词>: <区别>`）。

不支持多行折行标量（`|`、`>`）、未闭合行内数组、残缺 `examples`（有 `before` 缺 `after`）、其他块字段、非法缩进或深层嵌套；遇任一不合规行立即抛出含 `文件:行号` 的错误，绝不静默跳过。

## 修改后验证命令

修改任意词表后，在仓库根目录运行以下命令，确认结构、例句与语体回归全绿：

```sh
node --test tools/test/dictionary.test.mjs
node --test tools/test/*.test.mjs
```
