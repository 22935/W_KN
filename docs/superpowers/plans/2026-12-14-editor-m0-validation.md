# 编辑器升级 M0 选型验证实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development (recommended) or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 完成编辑器升级方案的 M0 选型验证：锁定编辑核心路线（Milkdown/Crepe 优先、Vditor 备选），并对复杂 Markdown 兼容门槛、中文输入法与 React 19 生命周期、性能基线、LaTeX 隔离编译环境产出实测依据。

**Architecture:** 全部验证资产位于 `scripts/m0/`（不属于 npm workspaces，其 `node_modules/` 已被仓库全局忽略规则覆盖）。`env-probe.mjs` 是无依赖 Node 脚本；harness 是独立 Vite + React 19（StrictMode）页面，暴露固定的 `window.__m0` 测试契约；验证驱动复用仓库根目录的 `playwright` 与 `gray-matter`，通过共享的 `driver.mjs` 在 127.0.0.1:5199 启动 harness 开发服务器；LaTeX 验证在 Docker 隔离容器（无网络、资源受限、`-norc` 金丝雀）中运行独立 `.tex` 样例。提交进仓库的证据写入 `docs/m0-validation/`；机器原始输出写入被忽略的 `test-results/m0/`。

**Tech Stack:** Node 22.16、React 19、Vite 6、Milkdown/Crepe（版本在任务 2 锁定）、CodeMirror 6（`codemirror`、`@codemirror/lang-markdown`）、Playwright ^1.56（根仓库）、gray-matter（根仓库）、KaTeX 0.16（根仓库）、Docker + latexmk/XeLaTeX/BibTeX。

**Spec:** `docs/superpowers/specs/2026-11-21-editor-upgrade-proposal.md` —— §2（路线与推荐组合）、§5（兼容门槛 1–5）、§6（集成与隔离边界）、§8（M0 范围与退出条件）、§9（性能目标）。

**执行环境说明:** 当前会话为完全文件权限，驱动脚本可以生成带管道 stdio 的子进程。

---

## 文件结构

```text
scripts/m0/
  env-probe.mjs                    任务 1：无依赖工具链探测
  harness/
    package.json                   任务 3：独立 harness 包（自有 node_modules）
    vite.config.mjs                任务 3：开发服务器 127.0.0.1:5199 strictPort
    index.html                     任务 3
    src/main.tsx                   任务 3：StrictMode 挂载
    src/App.tsx                    任务 3：单引擎模式切换 + window.__m0 契约
    src/VisualEditor.tsx           任务 3：Crepe 挂载（API 以安装版本类型定义为准）
    src/SourceEditor.tsx           任务 3：CodeMirror 6 Markdown 源码引擎
    src/style.css                  任务 3
    driver.mjs                     任务 3：共享 harness 生命周期助手（服务器+浏览器）
    smoke.mjs                      任务 3：__m0 契约验收
    roundtrip-check.mjs            任务 4：兼容门槛 1–5 实测
    ime-lifecycle-check.mjs        任务 5：输入法组合 + React 19 生命周期
    perf-check.mjs                 任务 6：三万字性能基线
  latex-samples/
    Dockerfile                     任务 7：TeX Live + Noto CJK 镜像
    english/main.tex  english/refs.bib
    chinese/main.tex chinese/refs.bib  chinese/.latexmkrc（金丝雀，-norc 下必须被忽略）
docs/m0-validation/
  2026-12-14-dependency-matrix.md  任务 2 证据
  2026-12-14-latex-environment.md  任务 7 证据
  2026-12-14-editor-m0-report.md   任务 8 结论
test-results/m0/                   被忽略的原始输出：env-probe.json、smoke-report.json、
                                   roundtrip-report.json、ime-lifecycle-report.json、
                                   perf-baseline.json、latex-<时间戳>/ 运行目录
```

`window.__m0` 契约（所有驱动依赖，任务 3 实现、任务 4–6 消费）：

```text
__m0.ready      boolean  当前引擎已装载文档并可接受输入
__m0.mode       'visual' | 'source'
__m0.setMode(m) 提交当前引擎事务后切换引擎（门槛 5 检查点）
__m0.setMarkdown(md)  以 md 装载文档；返回后 getMarkdown() 必须反映同一内容
__m0.getMarkdown()    返回当前引擎序列化的完整 Markdown
```

---

### 任务 1：环境探测脚本

**Files:**
- Create: `scripts/m0/env-probe.mjs`
- Output: `test-results/m0/env-probe.json`（被忽略）

- [ ] **步骤 1：写入探测脚本**

```js
// M0 环境探测：记录编辑器升级里程碑所需工具链的可用性与版本。
// 用法：node scripts/m0/env-probe.mjs（仓库根目录）
// 输出：stdout 打印 JSON，并写入 test-results/m0/env-probe.json。
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const run = (cmd, args, timeout = 20000) => {
  const result = spawnSync(cmd, args, { encoding: 'utf8', timeout, windowsHide: true });
  if (result.error) return { found: false, error: result.error.code, status: null, version: '' };
  const firstLine = (result.stdout || '').trim().split(/\r?\n/)[0] || '';
  return { found: result.status === 0, error: null, status: result.status, version: firstLine };
};

const studio = JSON.parse(
  await readFile(new URL('../../apps/studio/package.json', import.meta.url), 'utf8'),
);

const probe = {
  generatedAt: new Date().toISOString(),
  node: process.version,
  npm: run('npm', ['--version']),
  studio: {
    react: studio.dependencies.react,
    vite: studio.devDependencies.vite,
    katex: studio.dependencies.katex,
    mermaid: studio.dependencies.mermaid,
    pdfjs: studio.dependencies['pdfjs-dist'],
  },
  docker: {
    cli: run('docker', ['--version']),
    serverVersion: run('docker', ['info', '--format', '{{.ServerVersion}}'], 30000),
  },
  latex: Object.fromEntries(
    ['latexmk', 'xelatex', 'pdflatex', 'biber', 'pandoc', 'kpsewhich'].map((tool) => [
      tool,
      run(tool, ['--version']),
    ]),
  ),
};

const outDir = new URL('../../test-results/m0/', import.meta.url);
await mkdir(outDir, { recursive: true });
await writeFile(new URL('env-probe.json', outDir), JSON.stringify(probe, null, 2), 'utf8');
console.log(JSON.stringify(probe, null, 2));
```

- [ ] **步骤 2：运行并核对输出**

Run: `node scripts/m0/env-probe.mjs`
Expected: stdout 为完整 JSON；`test-results/m0/env-probe.json` 存在。记录：docker CLI 与 daemon 是否可达（`docker.serverVersion.found`）、latexmk/xelatex/pdflatex/biber/pandoc/kpsewhich 的 `found` 与版本。2026-11-21 的提案检查记录为：PATH 可发现 docker、latexmk、xelatex、pdflatex、biber，未发现 pandoc；本次探测结果与其对比并记录差异。

- [ ] **步骤 3：提交**

```powershell
git add scripts/m0/env-probe.mjs
git commit -m "chore: add M0 environment probe"
```

---

### 任务 2：依赖选型调研与版本锁定

**Files:**
- Create: `docs/m0-validation/2026-12-14-dependency-matrix.md`

- [ ] **步骤 1：采集路线 A 候选包元数据**

在仓库根目录运行（每个命令记录 stdout 原样）：

```powershell
npm view @milkdown/crepe version license dist.unpackedSize peerDependencies
npm view @milkdown/core version license dist.unpackedSize
npm view @milkdown/preset-gfm version license dist.unpackedSize
npm view codemirror version license dist.unpackedSize
npm view @codemirror/lang-markdown version license dist.unpackedSize
```

再用 `npm search milkdown --json` 与 Web 检索（官方文档：<https://milkdown.dev/docs/guide/using-crepe>）列出与公式（KaTeX）、GFM 表格、脚注、图片、Mermaid 相关的官方或社区插件候选；对每个候选运行 `npm view <pkg> version license dist.unpackedSize` 记录。CodeMirror 的 LaTeX/BibTeX 语言包按提案 §2 要求核实：`npm search codemirror latex --json`、`npm search codemirror bibtex --json`，对候选记录版本、许可、最近发布时间。M0 只记录可用性与许可结论并实测高亮可加载；完整 LaTeX 语言服务不在 M0 范围（提案 §2：不把语法着色等同于完整语言服务），该边界写入矩阵备注。

- [ ] **步骤 2：采集路线 B 备选元数据**

```powershell
npm view vditor version license dist.unpackedSize
```

- [ ] **步骤 3：写入判定矩阵**

创建 `docs/m0-validation/2026-12-14-dependency-matrix.md`，表格列：包 | 锁定版本 | 许可 | 解包体积 | 对 React 19 / 运行时的要求 | 维护信号（最近发布、下载量） | 判定（采用 / 备选 / 拒绝）| 备注。判定规则：

1. 许可必须为 MIT 或兼容且无 copyleft 传染（砚山为私有仓库但产物需可分发）；
2. 与 React 19、Vite 6、Node 22.16 兼容（peerDependencies 核对）；
3. 最近发布距当前不超过 12 个月或仓库活跃；
4. 路线 A 合计新增体积与路线 B 对比记录在矩阵末尾；
5. KaTeX 复用根仓库 `katex@0.16.27`，不重复引入。

矩阵末尾给出「锁定版本清单」：M1 实施要安装的精确 `包@版本` 列表（任务 3 消费）。

- [ ] **步骤 4：提交**

```powershell
git add docs/m0-validation/2026-12-14-dependency-matrix.md
git commit -m "docs: record M0 dependency matrix"
```

---

### 任务 3：路线 A 验证 harness 骨架

**Files:**
- Create: `scripts/m0/harness/package.json`、`vite.config.mjs`、`index.html`、`src/main.tsx`、`src/App.tsx`、`src/VisualEditor.tsx`、`src/SourceEditor.tsx`、`src/style.css`、`driver.mjs`、`smoke.mjs`

- [ ] **步骤 1：创建包骨架与配置**

`scripts/m0/harness/package.json`：

```json
{
  "name": "m0-editor-harness",
  "private": true,
  "version": "0.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build"
  },
  "dependencies": {
    "react": "^19.0.0",
    "react-dom": "^19.0.0"
  },
  "devDependencies": {
    "@vitejs/plugin-react": "^4.3.0",
    "vite": "^6.0.0"
  }
}
```

`scripts/m0/harness/vite.config.mjs`：

```js
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { host: '127.0.0.1', port: 5199, strictPort: true },
});
```

`scripts/m0/harness/index.html`：

```html
<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <title>M0 Editor Harness</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

安装依赖（milkdown/codemirror 的精确版本取任务 2 矩阵「锁定版本清单」，将 `<锁定>` 替换为清单中的版本号）：

```powershell
Set-Location scripts/m0/harness
npm install
npm install @milkdown/crepe@<锁定> @milkdown/core@<锁定> @milkdown/preset-gfm@<锁定> codemirror@6.0.1 @codemirror/lang-markdown@<锁定>
Set-Location ../../..
```

- [ ] **步骤 2：核对 Crepe 安装版本的真实 API**

Crepe 的方法面随版本变化，本计划的 VisualEditor 以契约为准实现。运行：

```powershell
Get-ChildItem scripts/m0/harness/node_modules/@milkdown/crepe -Recurse -Filter *.d.ts | Select-Object -First 5 FullName
```

读取列出的类型定义文件，确认：构造参数（root/defaultValue）、创建与运行方法、`getMarkdown`/`setMarkdown` 等价物、销毁方法。对照官方指南 <https://milkdown.dev/docs/guide/using-crepe>。契约要求（硬性）：

1. `onReady(handle)` 在引擎可交互后调用，`handle.getMarkdown()` 返回当前序列化 Markdown；
2. `handle.setMarkdown(md)` 使随后 `getMarkdown()` 返回与 `md` 一致的内容（引擎往返规范化差异由任务 4 实测记录，不属于本契约失败）；若该版本无 setMarkdown 等价 API，允许以重挂载（key 变更）实现，验收标准不变；
3. 卸载时销毁引擎实例，StrictMode 双挂载不抛错。

- [ ] **步骤 3：写入 harness 源码**

`scripts/m0/harness/src/main.tsx`：

```tsx
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './style.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
```

`scripts/m0/harness/src/style.css`：

```css
body { margin: 0; font-family: system-ui, sans-serif; }
main { display: flex; flex-direction: column; height: 100vh; }
nav { display: flex; gap: 8px; align-items: center; padding: 8px; border-bottom: 1px solid #ddd; }
.visual-editor, .source-editor { flex: 1; overflow: auto; padding: 16px; }
```

`scripts/m0/harness/src/App.tsx`：

```tsx
import { useCallback, useEffect, useRef, useState } from 'react';
import { VisualEditor } from './VisualEditor';
import { SourceEditor } from './SourceEditor';

export type EngineMode = 'visual' | 'source';

export function App() {
  const [mode, setMode] = useState<EngineMode>('visual');
  const [text, setText] = useState('');
  const [engineReady, setEngineReady] = useState(false);
  const visualHandle = useRef<{ getMarkdown(): string; setMarkdown(markdown: string): void } | null>(null);

  const changeMode = useCallback(
    (next: EngineMode) => {
      if (next === mode) return;
      // 门槛 5：切换引擎前提交当前引擎事务，内容随 state 进入新引擎。
      if (mode === 'visual') setText(visualHandle.current?.getMarkdown() ?? text);
      setEngineReady(false);
      setMode(next);
    },
    [mode, text],
  );

  const setMarkdown = useCallback(
    (markdown: string) => {
      setText(markdown);
      if (mode === 'visual') {
        visualHandle.current?.setMarkdown(markdown);
        setEngineReady(true);
      }
      // source 模式下值经外部变更效应写入编辑器，onReady 报告就绪。
    },
    [mode],
  );

  const getMarkdown = useCallback(
    () => (mode === 'visual' ? (visualHandle.current?.getMarkdown() ?? text) : text),
    [mode, text],
  );

  useEffect(() => {
    window.__m0 = { ready: engineReady, mode, setMode: changeMode, setMarkdown, getMarkdown };
    return () => {
      delete window.__m0;
    };
  }, [engineReady, mode, changeMode, setMarkdown, getMarkdown]);

  return (
    <main>
      <nav>
        <button data-testid="mode-visual" aria-pressed={mode === 'visual'} onClick={() => changeMode('visual')}>
          可视化
        </button>
        <button data-testid="mode-source" aria-pressed={mode === 'source'} onClick={() => changeMode('source')}>
          源码
        </button>
        <span data-testid="ready">{engineReady ? 'ready' : 'loading'}</span>
      </nav>
      {mode === 'visual' ? (
        <VisualEditor
          initial={text}
          onReady={(handle) => {
            visualHandle.current = handle;
            setEngineReady(true);
          }}
        />
      ) : (
        <SourceEditor value={text} onChange={setText} onReady={() => setEngineReady(true)} />
      )}
    </main>
  );
}
```

`scripts/m0/harness/src/SourceEditor.tsx`（CodeMirror 6 API 稳定，直接采用）：

```tsx
import { useEffect, useRef } from 'react';
import { EditorState } from '@codemirror/state';
import { EditorView, updateListener } from '@codemirror/view';
import { basicSetup } from 'codemirror';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';

export function SourceEditor({
  value,
  onChange,
  onReady,
}: {
  value: string;
  onChange: (markdown: string) => void;
  onReady: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const latest = useRef({ value, onChange, onReady });
  latest.current = { value, onChange, onReady };

  useEffect(() => {
    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: latest.current.value,
        extensions: [
          basicSetup,
          markdown({ base: markdownLanguage }),
          updateListener.of((update) => {
            if (update.docChanged) latest.current.onChange(update.state.doc.toString());
          }),
        ],
      }),
    });
    viewRef.current = view;
    latest.current.onReady();
    return () => view.destroy();
  }, []);

  // 外部 setMarkdown 在 source 模式下的文档替换；编辑器自身输入造成的值相同则跳过。
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (value !== current) {
      view.dispatch({ changes: { from: 0, to: current.length, insert: value } });
    }
  }, [value]);

  return <div ref={host} className="source-editor" />;
}
```

`scripts/m0/harness/src/VisualEditor.tsx` 按步骤 2 核对的类型定义实现，满足文件头注释中的三条契约；组件外壳固定为：

```tsx
import { useEffect, useRef } from 'react';

export type VisualHandle = { getMarkdown(): string; setMarkdown(markdown: string): void };

export function VisualEditor({
  initial,
  onReady,
}: {
  initial: string;
  onReady: (handle: VisualHandle) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // 以锁定版本的 Crepe API 挂载引擎（root=host.current, defaultValue=initial），
    // create/run 完成后调用 onReady({ getMarkdown, setMarkdown })，卸载时销毁实例。
    // 具体调用以 node_modules/@milkdown/crepe 类型定义与官方指南为准。
  }, []);
  return <div ref={host} className="visual-editor" />;
}
```

- [ ] **步骤 4：写入共享驱动助手与验收脚本**

`scripts/m0/harness/driver.mjs`：

```js
// M0 共享驱动助手：启动 harness 开发服务器、提供 Playwright 页面，并确保两者拆除。
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const harnessDir = fileURLToPath(new URL('.', import.meta.url));
const viteBin = `${harnessDir}node_modules/vite/bin/vite.js`;
export const HARNESS_URL = 'http://127.0.0.1:5199/';

async function waitForServer(url, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`harness dev server not ready at ${url}`);
}

export async function withHarness(run) {
  const server = spawn(process.execPath, [viteBin], { cwd: harnessDir, stdio: 'ignore' });
  let browser;
  try {
    await waitForServer(HARNESS_URL);
    try {
      browser = await chromium.launch({ headless: true });
    } catch {
      // 沿用仓库 tests/deployment.mjs 的通道回退：bundled chromium 不可用时用系统 Chrome。
      browser = await chromium.launch({ headless: true, channel: 'chrome' });
    }
    const page = await browser.newPage();
    await run({ page, browser });
  } finally {
    await browser?.close().catch(() => {});
    if (server.pid && process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      server.kill('SIGKILL');
    }
  }
}

export async function writeReport(name, data) {
  const { mkdir, writeFile } = await import('node:fs/promises');
  const dir = new URL('../../../test-results/m0/', import.meta.url);
  await mkdir(dir, { recursive: true });
  await writeFile(new URL(name, dir), JSON.stringify(data, null, 2), 'utf8');
  console.log(JSON.stringify(data, null, 2));
  return data;
}
```

`scripts/m0/harness/smoke.mjs`：

```js
// 任务 3 验收：window.__m0 契约端到端可用。
// 运行：node scripts/m0/harness/smoke.mjs（仓库根目录）
import { withHarness, writeReport } from './driver.mjs';

await withHarness(async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto('http://127.0.0.1:5199/');
  await page.waitForFunction(() => window.__m0?.ready === true, null, { timeout: 30000 });

  const seed = '# 标题\n\n正文段落 with $$x^2$$ and `code`.\n';
  await page.evaluate((md) => window.__m0.setMarkdown(md), seed);
  await page.waitForFunction(() => window.__m0.getMarkdown().includes('标题'));

  await page.locator('[data-testid="mode-source"]').click();
  await page.waitForFunction(() => window.__m0.mode === 'source' && window.__m0.ready === true);
  const fromSource = await page.evaluate(() => window.__m0.getMarkdown());

  await page.locator('[data-testid="mode-visual"]').click();
  await page.waitForFunction(() => window.__m0.mode === 'visual' && window.__m0.ready === true);
  const backInVisual = await page.evaluate(() => window.__m0.getMarkdown());

  await writeReport('smoke-report.json', {
    seedVisibleInSource: fromSource.includes('标题'),
    switchPreserved: backInVisual.includes('标题') && backInVisual.includes('$$x^2$$'),
    pageErrors: errors,
  });
  if (errors.length) throw new Error(`page errors: ${errors.join('; ')}`);
});
```

- [ ] **步骤 5：运行验收**

Run: `node scripts/m0/harness/smoke.mjs`
Expected: 退出码 0；`test-results/m0/smoke-report.json` 中 `seedVisibleInSource=true`、`switchPreserved=true`、`pageErrors=[]`。若 Crepe 挂载 API 与契约不符，回到步骤 2 按类型定义修正 VisualEditor 后重跑。

- [ ] **步骤 6：提交**

```powershell
git add scripts/m0/harness
git commit -m "chore: scaffold M0 editor validation harness"
```

---

### 任务 4：复杂 Markdown 往返验证（兼容门槛 1–5）

**Files:**
- Create: `scripts/m0/harness/roundtrip-check.mjs`
- Output: `test-results/m0/roundtrip-report.json`

- [ ] **步骤 1：写入驱动**

fixture 集合与 `tests/canvas.test.mjs` 第 28–37 行一致；来源为全部 28 篇公开文章（去 Front Matter 正文）+ 8 个 fixture，共 36 个来源。

```js
// M0 兼容门槛 1–5（提案 §5）： untouched 装载往返、切换检查点与逐语法存活实测。
// 运行：node scripts/m0/harness/roundtrip-check.mjs（仓库根目录）
import { readFile, readdir } from 'node:fs/promises';
import matter from 'gray-matter';
import { withHarness, writeReport } from './driver.mjs';

const fixtures = [
  '',
  '\r\n# CRLF\r\n\r\ntext  \r\n',
  '\n\n',
  '[link][id]\n\n[id]: https://example.com\n',
  '<script>alert(1)</script>\n\n| a | b |\n| - | - |\n| 1 | 2 |',
  "```python\nx = '$$'\n\nprint(x)\n```\n\n$$\na^2\n$$\n",
  '~~~js\n```\n~~~\n',
  '## 中文\n\n> 一段引文\n>\n> 下一段\n\n- [x] task\n  - child\n',
];

// 关键语法类别的存活标记（门槛 4：未知/危险语法的处置被记录而非静默丢弃）。
const syntaxTokens = {
  'fixture-1': ['# CRLF'],
  'fixture-3': ['[link][id]', '[id]: https://example.com'],
  'fixture-4': ['| a | b |', '| 1 | 2 |'],
  'fixture-5': ['$$', 'a^2', "x = '$$'", 'print(x)'],
  'fixture-6': ['~~~'],
  'fixture-7': ['## 中文', '> 一段引文', '- [x] task'],
};

const postsDir = new URL('../../../src/content/posts/', import.meta.url);
const sources = [];
for (const name of (await readdir(postsDir)).filter((file) => file.endsWith('.md'))) {
  const raw = await readFile(new URL(name, postsDir), 'utf8');
  sources.push({ id: `posts/${name}`, body: matter(raw).content });
}
fixtures.forEach((body, index) => sources.push({ id: `fixture-${index}`, body }));

const firstDifference = (left, right) => {
  const limit = Math.min(left.length, right.length);
  for (let index = 0; index < limit; index += 1) if (left[index] !== right[index]) return index;
  return left.length === right.length ? -1 : limit;
};

await withHarness(async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  await page.goto('http://127.0.0.1:5199/');
  await page.waitForFunction(() => window.__m0?.ready === true, null, { timeout: 30000 });

  const setAndWait = async (markdown) => {
    await page.evaluate((md) => window.__m0.setMarkdown(md), markdown);
    await page.waitForFunction(() => window.__m0.ready === true);
  };

  const rows = [];
  for (const [index, source] of sources.entries()) {
    await setAndWait(source.body);
    const untouched = await page.evaluate(() => window.__m0.getMarkdown());
    // 门槛 5 抽样：每第三个来源额外验证 可视化→源码→可视化 切换保内容。
    let switchPreserved = null;
    if (index % 3 === 0) {
      await page.locator('[data-testid="mode-source"]').click();
      await page.waitForFunction(() => window.__m0.mode === 'source' && window.__m0.ready === true);
      await page.locator('[data-testid="mode-visual"]').click();
      await page.waitForFunction(() => window.__m0.mode === 'visual' && window.__m0.ready === true);
      const afterSwitch = await page.evaluate(() => window.__m0.getMarkdown());
      switchPreserved = afterSwitch === untouched;
    }
    const tokens = syntaxTokens[source.id] ?? [];
    rows.push({
      id: source.id,
      untouchedIdentical: untouched === source.body,
      untouchedFirstDifference: firstDifference(source.body, untouched),
      untouchedLengthDelta: untouched.length - source.body.length,
      switchPreserved,
      syntaxSurvival: Object.fromEntries(
        tokens.map((token) => [token, untouched.includes(token)]),
      ),
    });
  }

  // 门槛 3 计量：对第一篇文章做单字符编辑，记录规范化范围。
  const article = sources.find((source) => source.id.startsWith('posts/'));
  await setAndWait(article.body);
  await page.locator('.visual-editor').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('测');
  const edited = await page.evaluate(() => window.__m0.getMarkdown());

  await writeReport('roundtrip-report.json', {
    sourceCount: sources.length,
    untouchedIdenticalCount: rows.filter((row) => row.untouchedIdentical).length,
    switchCheckedCount: rows.filter((row) => row.switchPreserved !== null).length,
    switchPreservedCount: rows.filter((row) => row.switchPreserved === true).length,
    editSample: {
      id: article.id,
      editedContainsMarker: edited.includes('测'),
      editedLengthDelta: edited.length - article.body.length,
      editedFirstDifference: firstDifference(article.body, edited),
    },
    pageErrors,
    rows,
  });
  if (pageErrors.length) throw new Error(`page errors: ${pageErrors.join('; ')}`);
});
```

- [ ] **步骤 2：运行并核对**

Run: `node scripts/m0/harness/roundtrip-check.mjs`
Expected: 退出码 0（36 个来源全部完成，`pageErrors=[]`）。判定规则（写入任务 8 报告）：

1. `untouchedIdenticalCount` 与逐行 `untouchedLengthDelta` 记录引擎的往返规范化程度（门槛 1/3 的实测依据：若全部不一致，说明引擎装载即规范化，M1 必须提供差异说明与快照）；
2. `syntaxSurvival` 中任何 `false` 标记门槛 4 风险语法类别——该类别文档在 M1 留在源码模式或提供受保护原始块；
3. `switchPreservedCount === switchCheckedCount` 为门槛 5 通过；fixture-4 的 `<script>` 若被引擎清除属安全行为，记录而非失败；pageerror 非零即失败。

- [ ] **步骤 3：提交**

```powershell
git add scripts/m0/harness/roundtrip-check.mjs
git commit -m "test: add M0 markdown round-trip check"
```

---

### 任务 5：中文输入法与 React 19 生命周期验证

**Files:**
- Create: `scripts/m0/harness/ime-lifecycle-check.mjs`
- Output: `test-results/m0/ime-lifecycle-report.json`

- [ ] **步骤 1：写入驱动**

```js
// M0 输入法与 React 19 生命周期验证（提案 §3.1/§5）：组合期间不得强制序列化；
// StrictMode 双挂载、快速切换与重载不得丢内容或抛错。
// 运行：node scripts/m0/harness/ime-lifecycle-check.mjs（仓库根目录）
import { withHarness, writeReport } from './driver.mjs';

await withHarness(async ({ page, browser }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto('http://127.0.0.1:5199/');
  await page.waitForFunction(() => window.__m0?.ready === true, null, { timeout: 30000 });

  const cdp = await browser.newCDPSession(page);
  await page.evaluate(() => window.__m0.setMarkdown(''));
  await page.locator('.visual-editor').click();

  // 拼音组合开始：文档必须保持不变（组合期间不强制序列化/重建）。
  const before = await page.evaluate(() => window.__m0.getMarkdown());
  await cdp.send('Input.imeSetComposition', { text: 'nihao', selectionStart: 5, selectionEnd: 5 });
  await page.waitForTimeout(300);
  const during = await page.evaluate(() => window.__m0.getMarkdown());
  // 提交组合为中文文本。
  await cdp.send('Input.insertText', { text: '你好' });
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => window.__m0.getMarkdown());

  // 快速模式切换必须保内容（门槛 5 检查点行为）。
  const seed = '## 快速切换\n\n段落内容。\n';
  await page.evaluate((md) => window.__m0.setMarkdown(md), seed);
  for (let index = 0; index < 10; index += 1) {
    await page.locator(index % 2 ? '[data-testid="mode-visual"]' : '[data-testid="mode-source"]').click();
  }
  await page.waitForFunction(() => window.__m0.ready === true);
  const afterSwitching = await page.evaluate(() => window.__m0.getMarkdown());

  // StrictMode 重载压力：三次全新挂载均就绪且无错误。
  for (let index = 0; index < 3; index += 1) {
    await page.reload();
    await page.waitForFunction(() => window.__m0?.ready === true, null, { timeout: 30000 });
  }

  await writeReport('ime-lifecycle-report.json', {
    composition: {
      heldDuringComposition: during === before,
      committedTextVisible: after.includes('你好'),
      before,
      during,
      after,
    },
    rapidSwitchPreserved: afterSwitching.includes('快速切换') && afterSwitching.includes('段落内容'),
    reloadCount: 3,
    errors,
  });
  if (errors.length) throw new Error(`page errors: ${errors.join('; ')}`);
});
```

- [ ] **步骤 2：运行并核对**

Run: `node scripts/m0/harness/ime-lifecycle-check.mjs`
Expected: 退出码 0；`heldDuringComposition=true`、`committedTextVisible=true`、`rapidSwitchPreserved=true`、`errors=[]`。若无头 Chromium 未把 `Input.imeSetComposition` 投递为真实组合事件（`during` 已变但非提交所致），在驱动中追加合成 `CompositionEvent`（compositionstart/updateend/end）变体复测，并把两种证据都写入报告；结论以真实事件路径为准、合成路径作旁证。

- [ ] **步骤 3：提交**

```powershell
git add scripts/m0/harness/ime-lifecycle-check.mjs
git commit -m "test: add M0 IME and lifecycle check"
```

---

### 任务 6：性能基线

**Files:**
- Create: `scripts/m0/harness/perf-check.mjs`
- Output: `test-results/m0/perf-baseline.json`

- [ ] **步骤 1：写入驱动**

```js
// M0 性能基线（提案 §9）：三万字文章首次可编辑不超过 2 秒；
// 连续输入无明显卡顿（操作化：采样帧间隔最大值 < 100ms）。
// 运行：node scripts/m0/harness/perf-check.mjs（仓库根目录）
import { withHarness, writeReport } from './driver.mjs';

const paragraph =
  '砚山工作台性能基线段落：快速输入混合中文与 English text with $$x^2$$ formulas and `inline code` under load. ';
let big = '';
let section = 0;
while (big.length < 30000 && section < 400) {
  section += 1;
  big += `## Section ${section}\n\n${paragraph}${paragraph}\n\n`;
}
const lastMarker = `## Section ${section}`;

await withHarness(async ({ page }) => {
  await page.goto('http://127.0.0.1:5199/');
  await page.waitForFunction(() => window.__m0?.ready === true, null, { timeout: 30000 });

  // 首次可编辑时间：setMarkdown 到大文档完整序列化且引擎就绪。
  const firstEditableMs = await page.evaluate(
    async ({ markdown, marker }) => {
      const started = performance.now();
      window.__m0.setMarkdown(markdown);
      await new Promise((resolve) => {
        const tick = () => {
          if (window.__m0.ready && window.__m0.getMarkdown().includes(marker)) resolve(null);
          else requestAnimationFrame(tick);
        };
        tick();
      });
      return performance.now() - started;
    },
    { markdown: big, marker: lastMarker },
  );

  // 连续输入：输入 160 字符期间采样 rAF 帧间隔。
  await page.evaluate(() => {
    window.__frames = [];
    window.__sampling = true;
    const sample = (time) => {
      window.__frames.push(time);
      if (window.__sampling) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await page.locator('.visual-editor').click();
  const typedAt = Date.now();
  await page.keyboard.type('性能基线输入测试'.repeat(20), { delay: 5 });
  const typeDurationMs = Date.now() - typedAt;
  const gaps = await page.evaluate(() => {
    window.__sampling = false;
    const deltas = [];
    for (let index = 1; index < window.__frames.length; index += 1) {
      deltas.push(window.__frames[index] - window.__frames[index - 1]);
    }
    deltas.sort((left, right) => left - right);
    const pick = (quantile) =>
      deltas.length ? deltas[Math.min(deltas.length - 1, Math.floor(quantile * deltas.length))] : null;
    return {
      count: deltas.length,
      p50: pick(0.5),
      p95: pick(0.95),
      max: deltas.length ? deltas[deltas.length - 1] : null,
    };
  });

  await writeReport('perf-baseline.json', {
    chars: big.length,
    firstEditableMs: Math.round(firstEditableMs),
    firstEditableTargetMs: 2000,
    typedChars: 160,
    typeDurationMs,
    frameGaps: gaps,
    maxFrameGapTargetMs: 100,
  });
});
```

- [ ] **步骤 2：运行并核对**

Run: `node scripts/m0/harness/perf-check.mjs`
Expected: 退出码 0；报告记录 `chars≥30000`、`firstEditableMs` 与 2000ms 目标对比、帧间隔 p50/p95/max 与 100ms 操作化目标对比。数值本身即 M1 校准基线（提案 §9：由 M0 基线校准），达标与否写入任务 8 报告，不在本任务内调整目标。

- [ ] **步骤 3：提交**

```powershell
git add scripts/m0/harness/perf-check.mjs
git commit -m "test: add M0 performance baseline check"
```

---

### 任务 7：LaTeX 隔离编译验证（中英文样例）

**Files:**
- Create: `scripts/m0/latex-samples/Dockerfile`、`english/main.tex`、`english/refs.bib`、`chinese/main.tex`、`chinese/refs.bib`、`chinese/.latexmkrc`（金丝雀）
- Create: `docs/m0-validation/2026-12-14-latex-environment.md`
- Output: `test-results/m0/latex-<时间戳>/`（被忽略）

- [ ] **步骤 1：写入样例与镜像定义**

`scripts/m0/latex-samples/english/main.tex`：

```tex
\documentclass[12pt]{article}
\usepackage{amsmath}
\title{M0 English Compilation Sample}
\author{Yanshan}
\begin{document}
\maketitle
\section{Introduction}
This sample verifies the isolated LaTeX toolchain for the editor upgrade milestone \cite{yanshan2026}.
\begin{equation}
E = mc^2
\end{equation}
\bibliographystyle{unsrt}
\bibliography{refs}
\end{document}
```

`scripts/m0/latex-samples/english/refs.bib`：

```bibtex
@misc{yanshan2026,
  author = {Yanshan},
  title = {Local Editor Validation Sample},
  year = {2026},
  note = {M0 compilation fixture, English sample}
}
```

`scripts/m0/latex-samples/chinese/main.tex`（字体显式指定，符合提案 §3.3「中文模板与字体显式随环境验证」）：

```tex
\documentclass[12pt]{article}
\usepackage{fontspec}
\usepackage{xeCJK}
\setCJKmainfont{Noto Serif CJK SC}
\setCJKsansfont{Noto Sans CJK SC}
\title{M0 中文编译样板}
\author{砚山}
\begin{document}
\maketitle
\section{引言}
本样板验证 XeLaTeX 中文编译链路 \cite{yanshan2026}。
\begin{equation}
\sum_{i=1}^{n} x_i^2
\end{equation}
\bibliographystyle{unsrt}
\bibliography{refs}
\end{document}
```

`scripts/m0/latex-samples/chinese/refs.bib`：

```bibtex
@misc{yanshan2026,
  author = {Yanshan},
  title = {本地编辑器验证样例},
  year = {2026},
  note = {M0 编译 fixture，中文样板}
}
```

`scripts/m0/latex-samples/chinese/.latexmkrc`（金丝雀：若 latexmk 无视 `-norc` 读取了它，编译必然失败）：

```perl
# Canary: latexmk must ignore this file under -norc; compilation success proves it.
$xelatex = 'exit 1;';
```

`scripts/m0/latex-samples/Dockerfile`：

```dockerfile
FROM texlive/texlive:latest
RUN apt-get update \
 && apt-get install -y --no-install-recommends fonts-noto-cjk \
 && rm -rf /var/lib/apt/lists/*
```

- [ ] **步骤 2：构建镜像并核对中文字体**

```powershell
docker build -t m0-texlive-cjk scripts/m0/latex-samples
docker run --rm m0-texlive-cjk fc-list :lang=zh
```

Expected: 构建成功；`fc-list` 输出含 Noto Sans/Serif CJK SC。若字体族名与样例不一致，按实际输出调整 `main.tex` 的 `\setCJK*` 字体名并记录。镜像构建属环境准备阶段，允许联网；编译运行必须无网络。

- [ ] **步骤 3：隔离编译运行**

```powershell
$run = "$PWD/test-results/m0/latex-$(Get-Date -Format yyyyMMdd-HHmmss)"
Copy-Item scripts/m0/latex-samples $run -Recurse
docker run --rm --network none --memory 2g --cpus 2 --pids-limit 256 -v "${run}:/work" -w /work/english m0-texlive-cjk latexmk -norc -xelatex -interaction=nonstopmode main.tex
docker run --rm --network none --memory 2g --cpus 2 --pids-limit 256 -v "${run}:/work" -w /work/chinese m0-texlive-cjk latexmk -norc -xelatex -interaction=nonstopmode main.tex
Test-Path "$run/english/main.pdf"
Test-Path "$run/chinese/main.pdf"
```

Expected: 两条 `Test-Path` 均为 `True`（中文样例成功同时证明金丝雀 `.latexmkrc` 被 `-norc` 忽略）。从 latexmk 输出记录实际执行的参考文献工具（bibtex 或 biber）。隔离核对（提案 §6）：`--network none`、内存/CPU/进程限制、仅挂载任务目录、`-norc`、无 shell-escape（latexmk 默认关闭）——逐项写入证据文档。

- [ ] **步骤 4：daemon 不可用时的处置（不得静默回退）**

若任务 1 探测显示 docker daemon 不可达或镜像拉取失败：按提案 §6「不能悄悄退回无隔离宿主机执行」，在证据文档中记录：(a) 宿主机工具链现状（任务 1 探测数据）；(b) 可选修复路径（安装/启用 Docker Desktop、WSL2、或评估受限运行服务）；(c) M0 退出条件「中英文论文均能编译」标记为环境缺口而非通过。宿主机直接跑 latexmk 不作为替代验收。

- [ ] **步骤 5：写入证据文档并提交**

创建 `docs/m0-validation/2026-12-14-latex-environment.md`，包含：镜像构建摘要、`fc-list :lang=zh` 输出、每样例运行结果（退出码、PDF 路径与大小、参考文献工具、日志中的警告/错误摘录）、金丝雀判定、隔离标志逐项核对、缺口与修复路径（如适用）。

```powershell
git add scripts/m0/latex-samples docs/m0-validation/2026-12-14-latex-environment.md
git commit -m "test: add M0 LaTeX sample projects and environment evidence"
```

---

### 任务 8：M0 结论报告

**Files:**
- Create: `docs/m0-validation/2026-12-14-editor-m0-report.md`

- [ ] **步骤 1：写入结论报告**

报告章节与证据来源一一对应（不得引入无证据的结论）：

```markdown
# 编辑器升级 M0 选型验证报告

日期：2026-12-14。依据：docs/superpowers/specs/2026-11-21-editor-upgrade-proposal.md §8 M0 退出条件。

## 1. 结论摘要
- 编辑核心路线：A（Milkdown/Crepe）/ B（Vditor）/ 混合 / 未定（写明理由与实测依据）
- 锁定版本清单：（任务 2 矩阵的精确 包@版本 表）
- LaTeX 隔离编译环境：可用 / 缺口（修复路径）
- M1 准入条件：满足 / 未满足（列出缺口）

## 2. 环境状态 ← test-results/m0/env-probe.json
工具 → 可用性/版本表；与 2026-11-21 提案检查记录的差异。

## 3. 依赖选型 ← docs/m0-validation/2026-12-14-dependency-matrix.md
路线对比、许可与体积结论、LaTeX/BibTeX 语言包可用性备注（完整语言服务留待 M3）。

## 4. Markdown 兼容（门槛 1–5）← test-results/m0/roundtrip-report.json
- untouched 往返：X/36 字节一致；规范化程度（lengthDelta 分布、firstDifference 示例）
- 逐语法存活表（fixture-1…7 的 syntaxSurvival）
- 单字符编辑差异样本（editSample）
- 切换保持：Y/12（门槛 5）
- pageErrors 必须为 0
- 门槛 4 判定：哪些语法类别需要源码模式保护或受保护原始块

## 5. 输入法与 React 19 ← test-results/m0/ime-lifecycle-report.json
组合保持 / 提交可见 / 快速切换 / 三次重载 / 错误列表；真实事件与合成旁证的说明。

## 6. 性能基线 ← test-results/m0/perf-baseline.json
firstEditableMs 对比 2000ms；帧间隔 p50/p95/max 对比 100ms；作为 M1 校准基线的解读。

## 7. LaTeX 隔离编译 ← docs/m0-validation/2026-12-14-latex-environment.md
中英文编译判定、金丝雀、隔离标志、BibTeX/Biber 工具、缺口与修复路径。

## 8. 风险与估算调整
按提案 §8：若发现编辑器兼容或编译环境问题，在锁定依赖前调整 M1–M4 估算并写明调整项。

## 9. M1 准入检查单
- [ ] 编辑核心已锁定（版本、许可、体积入档）
- [ ] 兼容策略有实测依据（规范化披露 + 快照 + 源码模式回退清单）
- [ ] 中英文论文可编译（或修复路径明确）
- [ ] 性能基线已记录
- [ ] React 19/输入法行为已验证
```

- [ ] **步骤 2：核对提案覆盖**

对照提案 §8 M0 行「A/B 路线样例、React 19/输入法、复杂 Markdown、LaTeX 容器编译、依赖许可和体积」与退出条件「确定编辑核心；中英文论文均能编译；兼容策略有实测依据」逐项确认报告已回答；未回答项写明原因与补救。

- [ ] **步骤 3：提交**

```powershell
git add docs/m0-validation/2026-12-14-editor-m0-report.md
git commit -m "docs: record M0 editor validation results"
```

---

## 验证收尾（全部任务完成后）

- [ ] 运行仓库既有回归确认 harness 资产未影响产品代码：`npm test`、`npm run check`、`npm run build`（harness 位于 scripts/m0/，不属于 workspaces，预期无影响）。
- [ ] 推送 GitHub 与 Gitee 并核对远端 SHA 一致。
