# M0 依赖选型调研与版本锁定矩阵

调研日期：2026-12-15（Asia/Shanghai）。依据：`docs/superpowers/plans/2026-12-14-editor-m0-validation.md` 任务 2、`docs/superpowers/specs/2026-11-21-editor-upgrade-proposal.md` §2/§5。
采集方式：仓库根目录 `npm view` / `npm search --json`、npm registry API（`api.npmjs.org/downloads/point/last-week`，2026-12-15 采集）、milkdown.dev 官方文档与 Crepe API 文档检索。所有体积为 `dist.unpackedSize`（字节）。

## 1. 判定矩阵

判定规则见第 6 节。判定列取值：采用 / 备选 / 拒绝。

| 包 | 锁定版本 | 许可 | 解包体积 | 对 React 19 / Vite 6 / Node 22.16 的要求 | 维护信号（最近发布、下载量） | 判定 | 备注 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| @milkdown/crepe | 7.25.0 | MIT | 3,588,135 B（3.42 MiB） | 框架无关（ProseMirror/DOM 挂载），无 React peerDependencies；React 19 StrictMode 生命周期由任务 3–5 实测；纯浏览器运行时，对 Node 22.16 无要求（仅构建期经 Vite 6 ESM 引入） | 2026-12-09 发布；周下载 905,816 | 采用 | 路线 A 可视化核心。内置 CrepeFeature.Latex（KaTeX 行内+块级公式）与 Table（行列管理/对齐/拖拽）特性（官方 Crepe API 文档）。直接依赖含 `katex ^0.19.0`、`vue ^3.5.20`、`codemirror ^6.0.1`、`remark-math ^6.0.0`、`@milkdown/kit 7.25.0`、`@codemirror/view/state/commands/language/language-data/theme-one-dark`、`dompurify`、`prosemirror-virtual-cursor`；无 peerDependencies。katex 0.19.x 为 harness node_modules 内传递依赖，与根仓库 katex@0.16.27 隔离并存（规则 5：不显式重复引入） |
| @milkdown/core | 7.25.0 | MIT | 288,398 B | 同 crepe（框架无关，浏览器运行时） | 2026-12-09 发布；周下载 1,527,283 | 采用 | 任务 3 安装清单要求显式锁定 |
| @milkdown/preset-gfm | 7.25.0 | MIT | 463,724 B | 同上 | 2026-12-09 发布；周下载 1,507,435 | 采用 | GFM 表格/删除线/任务列表预设；依赖 `remark-gfm ^4.0.1`（解析层含脚注语法）及 @milkdown/ctx/core/prose/utils/exception/transformer/preset-commonmark 7.25.0 |
| codemirror | 6.0.1（计划任务 3 显式钉住；registry latest 为 6.0.2） | MIT | 17,785 B（6.0.1）；6.0.2 为 21,258 B | 浏览器运行时，框架无关，无 peer 依赖 | registry modified 2026-02-07；周下载 17,360,279 | 采用 | 提供 `basicSetup`；源码模式引擎 |
| @codemirror/lang-markdown | 6.5.3 | MIT | 74,006 B | 同上 | 2026-11-28 发布；周下载 9,414,484 | 采用 | Markdown 高亮（`markdown({ base: markdownLanguage })`） |
| @milkdown/plugin-upload | 7.25.0（候选，未锁定） | MIT | 61,379 B | 同上 | 2026-12-09 发布；周下载 1,426,070 | 备选 | 官方图片粘贴/拖拽上传插件，对应提案 §3.1 图片需求；M0 harness 不安装，M1 引入 |
| @milkdown/plugin-diagram | 7.7.0（候选，未锁定） | MIT | 24,178 B | 同上 | 2025-04-06 发布（距调研日约 20 个月，超过规则 3 的 12 个月门槛）；周下载 1,065 | 备选（需复核） | Mermaid 渲染插件，但发布停滞且下载量极低，规则 3 仅凭「仓库活跃」不能充分支撑（milkdown 主仓活跃但该包 20 个月未发版）。M1 替代路径：Mermaid 作为受保护原始块保留、由预览侧渲染（根仓库已有 mermaid@11.4） |
| @milkdown/react | 7.25.0（未锁定） | MIT | 109,224 B | React 绑定层 | 2026-12-09 发布 | 备选 | M0 harness 以原生 DOM ref 挂载 Crepe 即可满足契约，无需 React 绑定；M1 若需命令面板/状态桥接再评估 |
| codemirror-lang-latex | —（不锁定） | **AGPL-3.0-or-later** | 860,831 B | — | 2026-11-15 发布；周下载 15,490 | 拒绝 | copyleft（AGPL）违反规则 1，禁止作为依赖引入。M0 仅记录可用性：**存在且活跃，但许可不可用**；完整 LaTeX 语言服务留待 M3（提案 §2：语法着色不等同于完整语言服务） |
| @texfolia/codemirror-lang-latex | 0.1.0-alpha.0（可用，未锁定） | MIT | 99,578 B | — | 2026-12-03 发布 | 备选（M3 候选） | 提供 LaTeX、BibTeX、BibTeX style 三种语言支持；alpha 阶段，成熟度待 M3 实测 |
| codemirror-lang-bib | 0.2.4（可用，未锁定） | MIT | 328,105 B | — | 2026-05-10 发布；周下载 2,126 | 备选（M3 候选） | CodeMirror 6 BibTeX 语言支持 |
| @citedrive/codemirror-lang-bibtex | 6.4.1（可用，未锁定） | MIT | 237,298 B | — | 2025-09-17 发布（约 15 个月，超过规则 3 的 12 个月门槛） | 备选（M3 候选） | BibTeX 语言支持，作为 codemirror-lang-bib 的后备 |
| vditor | 4.0.1（路线 B 备选，未安装） | MIT | 23,638,046 B（22.54 MiB） | 浏览器运行时，框架无关（提供原生 JS 及 Vue/React/Angular/Svelte 封装）；React 19 生命周期、离线资源（自带 assets）与语法往返均待验证 | registry modified 2026-12-13；changelog 4.0.1/2026-10-18（修复媒体渲染 XSS、升级 Mermaid 11.17.2）；周下载 64,558；latest=4.0.1，alpha=4.0.2-alpha.14 | 备选 | 路线 B：内置所见即所得/即时渲染/分屏三模式、公式、Mermaid、图片上传、GFM/CommonMark；唯一直接依赖 diff-match-patch ^1.0.5。解包体积为路线 A 五包合计的约 5.3 倍（见第 5 节） |
| katex | 0.16.27（根仓库既有，不重复引入） | MIT | —（根仓库既有） | — | — | 采用（复用） | 规则 5：博客/预览渲染复用根仓库 katex@0.16.27；Crepe 内部公式渲染使用其自带的 katex ^0.19.0 传递依赖，两者在 harness node_modules 中隔离 |
| mermaid | 11.4（根仓库既有，不重复引入） | MIT | —（根仓库既有） | — | — | 采用（复用） | Mermaid 预览侧渲染复用根仓库依赖；编辑器内 Mermaid 支持见 plugin-diagram 行 |

## 2. Milkdown 插件候选摘要（公式 / 表格 / 脚注 / 图片 / Mermaid）

来源：`npm search milkdown --json`（2026-12-15，官方 scope 包全部 7.25.0、MIT）、milkdown.dev 官方文档与 Crepe API 文档（GitHub 镜像 docs/api/crepe.md 检索结果）。

- **公式（KaTeX）**：推荐 Crepe 内置 `Crepe.Feature.Latex`（行内 + 块级公式，KaTeX 渲染，可配置 `katexOptions`）。**无需独立插件**——`@milkdown/plugin-katex` 在 registry 不存在（npm view 404）。Crepe 依赖 `katex ^0.19.0` 与 `remark-math ^6.0.0`。
- **GFM 表格**：推荐 `@milkdown/preset-gfm@7.25.0`（remark-gfm 表格解析）+ Crepe 内置 `Crepe.Feature.Table`（行列管理、对齐、拖拽）。
- **脚注**：**未发现专用插件包**——`@milkdown/plugin-footnote` 不存在（404），npm search milkdown 结果中亦无脚注相关包。解析层由 preset-gfm 的 `remark-gfm ^4.0.1` 覆盖（remark-gfm 含 GFM 脚注语法），但 Crepe/ProseMirror 层是否有脚注节点映射未核实；M0 往返 fixture 不含脚注，门槛 4 实测（任务 4）将给出存留证据。M1 若发现脚注被丢弃，按门槛 4 转入源码模式保护。
- **图片**：推荐 `@milkdown/plugin-upload@7.25.0`（官方，粘贴/拖拽上传，周下载 1,426,070）。M0 不安装，M1 引入。
- **Mermaid**：候选 `@milkdown/plugin-diagram@7.7.0`（官方 scope，MIT），但最近发布 2025-04-06、周下载仅 1,065——判定为「备选（需复核）」；M1 替代路径为受保护原始块 + 预览侧 mermaid@11.4 渲染。
- 其他官方包（未锁定，供 M1 参考）：@milkdown/kit（all-in-one，124,826 B）、@milkdown/preset-commonmark（685,438 B）、@milkdown/plugin-history / listener / clipboard / tooltip / indent / slash / cursor / block / trailing（均 7.25.0，MIT）。

## 3. CodeMirror LaTeX / BibTeX 语言包可用性（M0 边界）

提案 §2 要求核实可用语言包并实测高亮可加载；**M0 只记录可用性与许可结论，完整 LaTeX 语言服务留待 M3，语法着色不等同于完整语言服务**。本矩阵已按此边界记录，未做高亮实测（harness 源码模式仅装 `@codemirror/lang-markdown`）。

`npm search codemirror latex --json` / `npm search codemirror bibtex --json`（2026-12-15）结论：

- **LaTeX**：`codemirror-lang-latex@0.6.2`（2026-11-15，活跃，周下载 15,490）**可用但许可为 AGPL-3.0-or-later，判定拒绝**（规则 1 copyleft 传染）。MIT 替代：`@texfolia/codemirror-lang-latex@0.1.0-alpha.0`（2026-12-03，LaTeX+BibTeX+bst，alpha）。
- **BibTeX**：`codemirror-lang-bib@0.2.4`（2026-05-10，MIT）与 `@citedrive/codemirror-lang-bibtex@6.4.1`（2025-09-17，MIT，发布超 12 个月）均可用。
- 结论：**LaTeX/BibTeX 语言包生态可用**，M3 选定前以 MIT 候选（@texfolia alpha、codemirror-lang-bib）为准；AGPL 包不得引入。

## 4. 路线 B（Vditor）对比要点

- vditor@4.0.1：MIT，维护活跃（changelog 4.0.1/2026-10-18 含 XSS 修复与 Mermaid 11.17.2 升级；registry modified 2026-12-13），周下载 64,558。
- 功能面：所见即所得 / 即时渲染 / 分屏三模式、公式、脑图/图表/流程图、图片上传（拖拽/粘贴/CORS）、GFM+CommonMark、36+ 工具栏项——初期界面搭建成本低。
- 代价：解包体积 22.54 MiB（含自带 assets，离线资源需随包或 CDN 配置验证）；深度学术节点（引用键、题注、交叉引用）与 React 19 生命周期、语法往返未验证——按提案 §2 仅作 A 未通过时的低成本备选。

## 5. 路线 A 与路线 B 合计体积对比（规则 4）

| 路线 | 构成 | 解包体积合计 |
| --- | --- | --- |
| A（锁定五包） | crepe 3,588,135 + core 288,398 + preset-gfm 463,724 + codemirror@6.0.1 17,785 + lang-markdown 74,006 | **4,432,048 B ≈ 4.23 MiB** |
| A + plugin-upload（M1 预估） | 上 + 61,379 | 4,493,427 B ≈ 4.29 MiB |
| B | vditor 4.0.1 | **23,638,046 B ≈ 22.54 MiB**（另加 diff-match-patch，体积可忽略） |

**B / A ≈ 5.3 倍。** 注意事项：路线 A 五包合计不含传递依赖（vue、katex 0.19.x、@codemirror/* 子包、prosemirror 系列、remark 栈、dompurify 等），实际安装体积大于 4.23 MiB，精确安装体积以任务 3 `npm install` 后的 node_modules 实测为准；vditor 的 22.54 MiB 已含其自带 assets。即便计入传递依赖，路线 A 的锁定包基础体积仍显著小于路线 B。

## 6. 判定规则应用情况

1. **许可**：锁定包全部 MIT，无 copyleft 传染。唯一违反项 `codemirror-lang-latex`（AGPL-3.0-or-later）已拒绝；M3 语言包候选均限定 MIT。
2. **兼容性（React 19 / Vite 6 / Node 22.16）**：milkdown 全家与 codemirror 均无 React peerDependencies、框架无关、纯浏览器运行时；peerDependencies 核对结果：@milkdown/crepe 无 peerDependencies（其 vue/katex/codemirror 等为直接依赖）。React 19 StrictMode 与 IME 行为的最终判定由任务 3–5 实测给出，本矩阵不预设通过。
3. **维护信号**：锁定包最近发布均 ≤ 1 个月（milkdown 7.25.0 = 2026-12-09；lang-markdown 6.5.3 = 2026-11-28；codemirror modified 2026-02-07，周下载 1,700 万级），满足 12 个月门槛。`@milkdown/plugin-diagram`（2025-04-06）与 `@citedrive/codemirror-lang-bibtex`（2025-09-17）超过 12 个月，分别降为「备选（需复核）」「备选」而非采用。
4. **体积对比**：见第 5 节，已记录。
5. **KaTeX 复用**：harness 不显式安装 katex，复用根仓库 katex@0.16.27 的约定保持不变；Crepe 传递引入的 katex ^0.19.0 仅存在于 harness node_modules，不进入根仓库依赖树。

## 7. 锁定版本清单（任务 3 `npm install` 直接使用）

```text
@milkdown/crepe@7.25.0
@milkdown/core@7.25.0
@milkdown/preset-gfm@7.25.0
codemirror@6.0.1
@codemirror/lang-markdown@6.5.3
```

说明：`codemirror@6.0.1` 为计划任务 3 安装命令中显式钉住的版本（registry latest 为 6.0.2，MIT，差异仅补丁级；如主会话审阅后决定跟随 latest，替换为 6.0.2 即可，其余不变）。

## 8. 未能核实的包及原因

- `@milkdown/plugin-katex`、`@milkdown/plugin-footnote`、`@milkdown/plugin-audio`、`@milkdown/plugin-meta`：registry 404，包不存在（非网络故障），已作为「无此包」结论记录。
- GitHub `milkdown/awesome` 社区插件清单：raw.githubusercontent.com 抓取在本环境连接被拒（ECONNREFUSED），社区候选以 `npm search milkdown` 结果与官方文档检索为准，未纳入第三方社区包。
- 路线 A 传递依赖的精确安装体积：需任务 3 实际 `npm install` 后测量，本矩阵仅给出五包解包体积合计与定性说明。