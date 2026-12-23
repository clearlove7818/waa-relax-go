# 第三方许可

| 来源 | 作者 | 使用内容与许可 |
| --- | --- | --- |
| [STC-Simplified-Technical-Chinese](https://github.com/daimonia-ai/STC-Simplified-Technical-Chinese) | Daimonia（杭州代梦智能科技有限公司） | 中文规则与词表采用 [CC BY 4.0](LICENSE)；源技能与检查代码采用 [MIT](licenses/STC-MIT.txt) |
| [i-have-adhd](https://github.com/ayghri/i-have-adhd) | Ayoub Ghriss | 低负担交互规则改编，采用 [MIT](licenses/i-have-adhd-MIT.txt) |
| [tech-doc-style-chinese](https://github.com/Fenng/Tech-Doc-Style-Chinese) | Fenng | 协作说明参考，采用 [MIT](licenses/tech-doc-MIT.txt)；技能保持独立 |

## 改编说明

本包基于 STC 规则与词表二次开发并重构。完整保留中文表达规则与词表体系，融入语体规则（G23）、语体词表（`register.yaml`）与一屏价值决策分层机制。同时纳入界面说明句三档分流（W9）与正文来历规则（G20、I5）。并吸收 `tech-doc-style-chinese` 自然中文原则，调整语境裁决、引号、篇幅、回执、微文案快路径与 7 行常驻微契约。交互规则按任务类型重组，明确持续范围、耗时依据与完整交付边界。检查器保持只读离线无墙钟，含双风格引号、JSON 保护、线性引号配对、`--register` 联查与 `--jit` 投喂。同时提供界面回声、主题标题例外、极窄来历下限提示与汉字紧邻英文省略号提示。

整合后的规则、词表与中文说明均采用 [CC BY 4.0](LICENSE)；原创入口与适配代码采用 [MIT](LICENSE-CODE)。第三方完整版权、授权与免责声明保留在上方链接的许可文件中。

## 维护参考

- STC 同步基线（`v0.8.0`）、i-have-adhd 吸收来源（`v0.5.0`）与 `tech-doc-style-chinese` 兼容核验版本（`v0.4.0`），统一见[上游基线与演进台账](UPSTREAM-BASELINE.md#当前来源基线)。
- 验证方法参考 STC 的 [评测报告与证据说明](https://github.com/daimonia-ai/STC-Simplified-Technical-Chinese/tree/58ceab3ad9edb36c2ae4e1ad548945997b8a785b/benchmarks)（该评测数据仅覆盖 STC v0.4.1 之前版本）；本包实际验证方法见 [S5 验证候选版本](UPGRADE.md#s5--验证候选版本)，不包含上游评测数据包与重算脚本。
- [LINUX DO 提示词讨论](https://linux.do/t/topic/3129955)作为表达行为设计参考；其方法经提炼融入规则，不整段转载原文，也不视为带独立许可声明的规则包。

上述来源只用于维护期比较。日常使用 `waa-relax-go` 无需启用 STC 或 i-have-adhd；独立的 `tech-doc-style-chinese` 按任务与本包互补协作。
