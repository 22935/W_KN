# 编辑器升级 M0 选型验证报告

日期：2026-12-15（执行日；计划日期 2026-12-14）。依据：`docs/superpowers/specs/2026-11-21-editor-upgrade-proposal.md` §8 M0 退出条件与 `docs/superpowers/plans/2026-12-14-editor-m0-validation.md`。机器原始输出位于被忽略的 `test-results/m0/`（env-probe.json、smoke-report.json、roundtrip-report.json、roundtrip-report-preserve.json、ime-lifecycle-report.json、perf-baseline.json、latex-20261215-163937/、inspect-*.json）。

## 1. 结论摘要

- **编辑核心路线：A（Milkdown/Crepe 7.25.0）采用**。路线 B（vditor@4.0.1）仅作备选：解包体积为路线 A 锁定五包的约 5.3 倍，学术深度定制与 React 19 生命周期未验证。
- **锁定版本清单**：`@milkdown/crepe@7.25.0`、`@milkdown/core@7.25.0`、`@milkdown/preset-gfm@7.25.0`（注意：Crepe 经 `@milkdown/kit` 已内置 commonmark+gfm 预设，独立 preset-gfm 冗余但无害，保留以与矩阵一致）、`codemirror@6.0.1`、`@codemirror/lang-markdown@6.5.3`、`@codemirror/state@6.x`、`@codemirror/view@6.x`（后两者为 harness 直接导入声明）。harness 实际安装体积：9343 文件 / 85 MB（含 vue 3.5、katex 0.19、prosemirror、remark 栈、dompurify 等传递依赖）。
- **LaTeX 隔离编译环境：可用，中英文样例均编译成功**——M0 退出条件「中英文论文均能编译」通过（§7）。
- **兼容策略有实测依据**：38 来源双配置往返 + 路径不对称探针 + 规范化计量（§4）。
- **M1 准入：条件满足**，附五项集成要求（§9），全部来自实测发现。
- **配置判定：M1 可视化引擎基线采用 `preserveSource=true`**（untouched 字节一致 33/38，默认模式仅 5/38），配合差异披露与快照策略处理分歧文档与编辑后重序列化。

## 2. 环境状态 ← test-results/m0/env-probe.json（2026-12-15 复跑）

| 工具 | 状态 | 版本/说明 |
| --- | --- | --- |
| node | ✓ | v22.16.0 |
| npm | ✓ | 11.14.1（探测脚本已修复：Windows `.cmd` 包装器需 shell，否则误报 ENOENT） |
| docker CLI + daemon | ✓ | 29.6.2，daemon 可达 |
| latexmk | ✓ | 可用（版本首行为代码页提示，属预期） |
| xelatex | ✓ | XeTeX 3.141592653-2.6-0.999997, TeX Live 2025 |
| pdflatex | ✓ | pdfTeX 3.141592653-2.6-1.40.27, TeX Live 2025 |
| biber | ✓ | 2.20 |
| kpsewhich | ✓ | kpathsea 6.4.1 |
| **pandoc** | **✗ 未发现** | M2/M4 导出链需要；非 M0 退出条件。修复路径：安装 pandoc 并加入 PATH 后核验版本 |

与 2026-11-21 提案检查记录（PATH 可发现 docker、latexmk、xelatex、pdflatex、biber，未发现 pandoc）**完全一致**；本次新增观察：kpsewhich 可发现、docker daemon 可达。另记录：2026-12-15 晨观察到机器重启后 Docker Desktop 未自启（daemon 不可达），手动启动后恢复——M1/M3 的编译任务编排应包含 daemon 可用性预检。

studio 前端现状：react ^19.0.0、vite ^6.0.0、katex ^0.16.27、mermaid ^11.4.0、pdfjs-dist 5.7.284。

## 3. 依赖选型 ← docs/m0-validation/2026-12-14-dependency-matrix.md

- 路线 A 锁定五包全部 MIT、无 peerDependencies 冲突；框架无关（ProseMirror/DOM 挂载），与 React 19/Vite 6/Node 22.16 无构建冲突。
- Crepe 内置 `Crepe.Feature.Latex`（KaTeX 行内+块级公式）与 `Crepe.Feature.Table`；默认特性开关实测（源码 `defaultFeatures`）：Cursor/ListItem/LinkTooltip/ImageBlock/BlockEdit/Placeholder/Toolbar/CodeMirror/Table/Latex 启用，TopBar/AI 关闭。
- 体积：路线 A 锁定五包解包合计 4.23 MiB，路线 B vditor 22.54 MiB（5.3 倍）；harness 实际安装（含传递依赖）85 MB / 9343 文件。
- **许可拒绝**：`codemirror-lang-latex@0.6.2` 为 AGPL-3.0-or-later，违反规则 1，不得引入。M3 语言包候选限定 MIT：`@texfolia/codemirror-lang-latex@0.1.0-alpha.0`（LaTeX+BibTeX+bst，alpha 成熟度待 M3 实测）、`codemirror-lang-bib@0.2.4`、`@citedrive/codemirror-lang-bibtex@6.4.1`（备选，发布超 12 个月门槛）。M0 只记录可用性与许可结论；完整 LaTeX 语言服务留待 M3（提案 §2：语法着色不等同于完整语言服务）。
- 插件决策：`@milkdown/plugin-upload@7.25.0`（官方图片上传，M1 引入）；`@milkdown/plugin-diagram@7.7.0`（Mermaid）发布停滞约 20 个月、周下载 1,065 → 备选（需复核），M1 替代路径 = 受保护原始块 + 预览侧 mermaid@11.4 渲染；脚注无专用插件包（解析层由 remark-gfm 覆盖，往返实测见 §4，交互层留 M1）。
- KaTeX 复用约定：根仓库 katex@0.16.27 不重复引入；Crepe 传递的 katex ^0.19.0 仅存在于 harness node_modules。
- 未能核实项：`plugin-katex/footnote/audio/meta` registry 404（包不存在）；GitHub awesome 清单连接被拒（社区候选以 npm search + 官方文档为准）。

## 4. Markdown 兼容（门槛 1–5）← roundtrip 双报告 + smoke 报告 + inspect 探针

来源集：28 篇公开文章（去 Front Matter 正文）+ 10 个 fixture（计划复制 `tests/canvas.test.mjs` fixture 集，执行期补充 mermaid 与脚注两例——语料库对两者覆盖为 0，提案 §5.2 点名其语法类别），共 38 来源。两种配置各跑一遍：默认（preserveSource=false）与 preserve（preserveSource=true）。

### 门槛 1（untouched 装载字节保真）

- 默认模式：**5/38 字节一致**（fixture-0/5/7/8/9；文章 0/28——序列化器整篇规范化）。
- preserve 模式：**33/38 字节一致**（全部 10 个 fixture + 23/28 文章）。分歧 5 篇均为 CSDN 迁移文章：csdn-145044231（+685）、csdn-148831596（+4580）、csdn-149302965（+8393）、csdn-149697549（+4316）、csdn-149803709（+226）。

### 门槛 2（逐语法存活）

- fixture-1 CRLF：默认 delta −7（行尾 CRLF→LF 规范化，`# CRLF` 标题 token 存活）；preserve 字节一致。
- fixture-3 链接引用定义：默认 delta −10，`[link][id]` 与 `[id]: url` token 丢失——实测行为是引用链接被内联为 `[link](url)` 形式（语义保留、语法转换）；preserve 字节一致。
- fixture-4 script+表格：默认 delta +1（推断为结尾换行），表格 token 全存活；script 未在编辑器执行（全程 pageErrors=0）；script 原始文本的序列化层处置未做 token 级计量。
- fixture-5 代码围栏+块级公式：**两种模式均字节一致**（含围栏内 `x = '$$'` 边界与 `$$ a^2 $$` 块公式）。
- fixture-6 `~~~` 围栏：默认 delta +2，`~~~` token 丢失（转换为 ``` 围栏形式，内容存活）；preserve 字节一致。
- fixture-7 中文引文/任务列表：两种模式均字节一致。
- fixture-8 Mermaid 代码围栏：**两种模式均字节一致**（```mermaid 按带语言代码块处理，无损往返）。
- fixture-9 脚注：**两种模式均字节一致**（脚注语法无损往返）。
- 公式定界符（smoke 实测）：段中 `$$x^2$$` 在默认模式规范化为行内 `$x^2$`；独立行的块级 `$$` 不受影响（fixture-5 证明）。
- 语料覆盖：图片引用 25/28 篇（preserve 模式 23/28 篇字节一致，含图片文章）；mermaid/脚标语料 0 覆盖 → 已由 fixture 补测。

### 门槛 3（规范化计量）

首篇文章单字符编辑（Control+End + 输入「测」）：默认模式整篇差异 **1716 字符**，preserve 模式 **686 字符**（仅改动块重写）。默认模式 top delta：csdn-149302965 +8618、csdn-149697549 +4611、csdn-148831596 +4564、csdn-145044231 +1715、csdn-146323019 −572、csdn-146161492 −520。

### 门槛 4（保护判定）

默认模式需要源码模式保护或受保护原始块的语法类别：**链接引用定义**（被内联）、**~~~ 围栏**（转 ``` 形式）、**段中 $$ 定界符**（转行内 $）。preserve 模式下这些语法 untouched 时字节保留，但编辑后改动块仍按序列化器重写（表格列对齐填充实测 +4580）→ M1 保护清单即上述三类 + 未知语法披露策略。

### 门槛 5（切换检查点）

两种模式均 **12/13 通过**；唯一失败 = `posts/csdn-146323019.md`。机制（inspect 探针，preserve 模式）——**路径不对称**：`setMarkdown` 宏路径与 `defaultValue` 初始解析路径（模式切换重挂载所走路径）对同一文章产出不同：

- csdn-146323019（CRLF 源文件，23584 字符）：宏路径字节保留；初始解析路径 CRLF→LF 规范化（−963，首差异在偏移 10 = 首个行尾）。切换提交（getMarkdown → 重挂载初始解析）对该类文章丢失字节保真。
- csdn-148831596（表格文章，7137 字符）：反向不对称——初始解析路径字节保留；宏路径把 GFM 表格重序列化为列对齐填充（+4580，首差异在偏移 561 = 表格区域）。

### pageErrors

双模式往返、smoke、IME、perf 全程 **0**（script 未被执行，无渲染异常）。

### 配置判定

M1 基线采用 `preserveSource=true`；对分歧的 5 篇 CSDN 文章与编辑后文档执行 §5.3 差异说明 + 快照保留；引用定义/~~~ 围栏/段中 $$ 按 §5.4 进入源码模式回退或受保护原始块清单。

## 5. 输入法与 React 19 ← ime-lifecycle-report.json

- **CDP 真实组合事件投递成功**（无需合成旁证）：`compositionstart` → `compositionupdate(nihao)` → 提交（`Input.insertText("你好")`）→ `compositionupdate(你好)` + `compositionend(你好)`，事件链完整。
- 提交流程正确：`种子段落nihao` → `种子段落你好`；编辑器聚焦（contenteditable 直接点击）成功；控制台错误 0。
- **关键发现（held=False）**：组合期间 `getMarkdown()` 输出包含组合文本（`种子段落nihao`）——序列化读取会反映组合状态。**M1 自动保存必须以组合状态闸门化**（避免把拼音存入文档）；Crepe 自身 `setMarkdown` 在组合期间等待组合结束（API 源码语义），外部变更安全。
- React 19 生命周期：StrictMode 双挂载干净；快速切换 10 次内容保持 ✓；重载 3 次均就绪 ✓；无 pageerror/console 错误。
- harness 环境修复（已入库）：data-URI favicon 抑制 `/favicon.ico` 404 误报；Vue esm-bundler 特性标志在 vite 配置显式定义（消除警告）。

## 6. 性能基线 ← perf-baseline.json

- 30036 字符文档（中英混合 + `$$` 公式 + 行内代码）：首次可编辑（setMarkdown → 完整序列化 → ready）**128 ms**，目标 ≤2000 ms，余量 15.6 倍。
- 连续输入 160 字符（delay 5ms 节奏）：总耗时 2701 ms；rAF 帧间隔采样 648 个：p50=4.2 ms、p95=4.3 ms、**max=16.8 ms**，目标 <100 ms，余量约 6 倍。
- 连续输入无明显卡顿；本基线作为 M1 校准参考（提案 §9）。

## 7. LaTeX 隔离编译 ← docs/m0-validation/2026-12-14-latex-environment.md

- Docker daemon 29.6.2 可达；`m0-texlive-cjk` 镜像构建成功（texlive/texlive:latest 基础 + fonts-noto-cjk，约 52 秒，镜像 2.89GB）。
- 英文样例：退出码 0，main.pdf 15371 字节（%PDF- 有效），参考文献工具 bibtex（0.99e，blg 无警告），最终日志无 Warning/Error。
- 中文样例：退出码 0，main.pdf 21679 字节，bibtex；仅一条 fontspec Info（Noto CJK 无斜体字形，预期提示），NotoSerifCJKSC 字体族解析成功。
- 金丝雀判定通过：两次运行均 `Rc files read: NONE`（`-norc` 生效，`$xelatex='exit 1;'` 未被读取）。
- 隔离标志逐项核对：`--network none` ✓、`--memory 2g` ✓、`--cpus 2` ✓、`--pids-limit 256` ✓、仅挂载任务目录 ✓、`-norc` ✓、无 shell-escape（`restricted \write18 enabled`）✓。
- **M0 退出条件「中英文论文均能编译」：通过**。

## 8. 风险与估算调整

- **路径不对称（宏路径 vs 初始解析路径）实测存在**：M1 文档会话切换引擎前必须提交当前事务，并以 CRLF 文章与表格文章作为切换保真回归用例（§5.5 要求获得实证支撑）。M0 本身无估算调整。
- CRLF 文章规范化：csdn-146323019 实测 −963；默认模式 28/28 文章全部规范化 → 差异披露 + 快照策略为 M1 必选项。
- 表格列对齐填充：7KB 文章 +4580 → M1 需评估表格序列化选项或披露文案。
- pandoc 缺失：M2/M4 导出链环境缺口（非 M0 退出条件）；修复路径明确。
- Mermaid/脚注：fixture 级往返无损已证；编辑器交互层支持（节点映射、渲染、编辑命令）未测 → 列入 M1 交互测试清单。
- plugin-diagram 停滞：M1 Mermaid 走受保护原始块 + 预览侧渲染路径（矩阵判定）。

## 9. M1 准入检查单

- [x] 编辑核心已锁定（版本、许可、体积入档）：Crepe 7.25.0 路线 A，MIT，harness 实测 85 MB
- [x] 兼容策略有实测依据：38 来源双配置往返 + 路径不对称探针 + 规范化计量（本报告 §4）
- [x] 中英文论文可编译：LaTeX 隔离编译通过（§7）
- [x] 性能基线已记录：128 ms / 16.8 ms（§6）
- [x] React 19 与输入法行为已验证：StrictMode/快速切换/重载干净 + 组合事件链实测（§5）

M1 集成要求（来自实测发现，新增）：

1. 自动保存以组合状态闸门化（held=False 发现）。
2. `preserveSource=true` 基线 + 分歧文档的差异披露与快照策略（§5.3）。
3. 源码模式回退清单：链接引用定义、~~~ 围栏、段中 $$ 定界符、未知语法（§5.4）。
4. 切换事务提交与切换保真回归用例：CRLF 文章 + 表格文章（门槛 5 失败机制）。
5. pandoc 安装（M2 导出前置）。

## 附：Crepe 7.25.0 API 面（对照安装版类型定义与源码核实）

- 构造：`new Crepe({ root, defaultValue, preserveSource?, features?, featureConfigs? })`；commonmark/gfm 预设经 `@milkdown/kit` 内置；默认特性开关见 §3。
- 生命周期：`create(): Promise<Editor>`、`destroy(): Promise<Editor>`、`editor` getter、`readonly` / `setReadonly`。
- 读写：`getMarkdown(): string`（同步）；`setMarkdown(md, options?)`——创建后执行差异宏（同步生效、保留选区、可撤销），创建期间排队至视图就绪，**IME 组合期间等待组合结束**；`on(listener)` 注册 ListenerManager（markdownUpdated 等）。
- preserveSource 语义（源码注释）：开启后内容不变时 `getMarkdown` 与 markdownUpdated 监听返回装载时的 markdown；编辑后仅改动块重写、其余块尽可能保留源文本；默认关闭 = 整篇规范化序列化。
- 主题：`@milkdown/crepe/theme/frame.css`（另有 classic/nord 及暗色变体）；vue esm-bundler 需在打包器定义特性标志。
- 实测陷阱备忘：`updateListener` 是 `EditorView` 静态 Facet（非独立导出）；段中 `$$` 定界符规范化为行内 `$`；宏路径与初始解析路径对 CRLF/表格文章行为不对称（§4 门槛 5）。