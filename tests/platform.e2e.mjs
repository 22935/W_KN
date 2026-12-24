import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm, cp, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createReaderPdf } from "./helpers/paper-fixture.mjs";
const project = fileURLToPath(new URL("../", import.meta.url));
test(
  "砚山工作台：真实模块流程、版本、资源与移动布局",
  { timeout: 180000 },
  async (t) => {
    const root = await mkdtemp(join(tmpdir(), "yanshan-browser-"));
    await cp(
      join(project, "src/content/posts"),
      join(root, "src/content/posts"),
      { recursive: true },
    );
    await cp(
      join(project, "src/assets/imported"),
      join(root, "src/assets/imported"),
      { recursive: true },
    );
    const child = spawn(
      process.execPath,
      [join(project, "apps/api/server.mjs")],
      {
        env: { ...process.env, WKN_PROJECT_ROOT: root, STUDIO_PORT: "0" },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    let browser;
    let context;
    t.after(async () => {
      await context?.close();
      await browser?.close();
      child.kill();
      await new Promise((r) => {
        if (child.exitCode !== null) return r();
        child.once("exit", r);
      });
      await rm(root, { recursive: true, force: true });
    });
    const url = await new Promise((resolve, reject) => {
      let text = "";
      const timer = setTimeout(
        () => reject(new Error("启动超时 " + text)),
        60000,
      );
      child.stdout.on("data", (chunk) => {
        text += chunk;
        const match = text.match(/http:\/\/127\.0\.0\.1:\d+\/#token=[a-f0-9]+/);
        if (match) {
          clearTimeout(timer);
          resolve(match[0]);
        }
      });
      child.stderr.on("data", (chunk) => (text += chunk));
      child.once("exit", (code) => {
        clearTimeout(timer);
        reject(new Error("启动失败 " + code + " " + text));
      });
    });
    try {
      browser = await chromium.launch({ channel: "chrome", headless: true });
    } catch {
      browser = await chromium.launch({ headless: true });
    }
    context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("dialog", (d) => d.accept());
    await mkdir(join(project, "test-results"), { recursive: true });
    const newArticle = async () => {
      // 顶栏只在首页出现，「新建内容」入口随之只在首页可用。
      await nav("首页");
      await page.locator(".new-content-button").click();
      await page
        .getByRole("dialog", { name: "新建内容", exact: true })
        .getByRole("button", { name: /^技术博客/ })
        .click();
    };
    const nav = async (name) => {
      // 编辑区是沉浸式单栏，隐藏侧栏与顶栏，先点返回链接回到主导航。
      if ((await page.locator(".sidebar").count()) === 0) {
        await page.locator(".editor-heading .text-link").click();
        await page.locator(".sidebar").waitFor();
      }
      if (await page.locator(".mobile-menu").isVisible())
        await page
          .getByRole("button", { name: "打开导航", exact: true })
          .click();
      await page
        .locator(".sidebar")
        .getByRole("button", { name, exact: false })
        .click();
    };
    await page.goto(url);
    await page.getByRole("heading", { name: /你好，研究者/ }).waitFor();
    await page.screenshot({
      path: join(project, "test-results/yanshan-overview.png"),
      fullPage: true,
    });
    await t.test("首页真实统计、类型筛选、详情与键盘命令", async () => {
      const total = await page.evaluate(async () => {
        const headers = {
          Authorization: "Bearer " + sessionStorage.getItem("wkn-session"),
        };
        const current = await (
          await fetch("/api/v1/state", { headers })
        ).json();
        return current.documents.filter((doc) => !doc.metadata.sample).length;
      });
      assert.equal(
        await page
          .locator(".dashboard-metric")
          .first()
          .locator("strong")
          .innerText(),
        String(total),
      );
      await page
        .getByRole("group", { name: "最近内容类型" })
        .getByRole("button", { name: "笔记", exact: true })
        .click();
      for (const kind of await page
        .locator(".recent-list .kind-badge")
        .allTextContents())
        assert.equal(kind, "笔记");
      await page
        .getByRole("group", { name: "最近内容类型" })
        .getByRole("button", { name: "全部", exact: true })
        .click();
      if (total) {
        await page.locator(".recent-more").first().click();
        await page.getByRole("dialog", { name: "内容详情" }).waitFor();
        await page.getByRole("button", { name: "关闭详情" }).click();
      }
      await page.keyboard.press("Control+k");
      await page
        .getByRole("textbox", { name: "搜索内容与命令" })
        .fill("不存在的内容-查找验收");
      await page.getByText("没有找到相关内容", { exact: true }).waitFor();
      await page
        .getByRole("textbox", { name: "搜索内容与命令" })
        .fill("新建随笔");
      await page.keyboard.press("Enter");
      await page.getByLabel("文档标题", { exact: true }).waitFor();
      await nav("首页");
    });
    await t.test("项目跳转、内容列表、排序与零结果恢复", async () => {
      await nav("内容库");
      await page.getByLabel("新项目名称").fill("前端验收研究项目");
      await page.getByRole("button", { name: "创建项目", exact: true }).click();
      await page
        .locator(".project-rail")
        .locator(".project-item > button:first-child")
        .filter({ hasText: "前端验收研究项目" })
        .waitFor();
      await nav("首页");
      await page
        .getByRole("group", { name: "最近内容类型" })
        .getByRole("button", { name: "项目", exact: true })
        .click();
      await page
        .locator(".recent-open")
        .filter({ hasText: "前端验收研究项目" })
        .click();
      await page
        .getByRole("heading", { name: "前端验收研究项目", exact: true })
        .waitFor();
      await nav("内容库");
      await page.getByRole("button", { name: "网格视图", exact: true }).click();
      await page.locator(".document-card").first().waitFor();
      await page.getByRole("button", { name: "列表视图", exact: true }).click();
      await page.getByLabel("内容排序").selectOption("title");
      await page
        .getByPlaceholder("筛选标题、标签与摘要")
        .fill("未出现过的内容-过滤");
      await page.getByRole("heading", { name: "没有符合条件的内容" }).waitFor();
      await page.getByRole("button", { name: "清空筛选", exact: true }).click();
      await page.locator(".library-list-row").first().waitFor();
      await page.screenshot({
        path: join(project, "test-results/yanshan-library.png"),
        fullPage: true,
      });
      await nav("首页");
      await page
        .locator(".dashboard-metric")
        .filter({ hasText: "本月更新" })
        .click();
      await page.getByRole("button", { name: "清除本月更新筛选" }).waitFor();
      await page.getByRole("button", { name: "清除本月更新筛选" }).click();
      await nav("首页");
    });
    await t.test("文章写作、公式源码、保存与版本快照", async () => {
      await newArticle();
      await page.getByLabel("文档标题", { exact: true }).fill("砚山验收文章");
      await page
        .getByLabel("正文源码", { exact: true })
        .fill(
          '## 可理解的公式\n\n$x^2 + y^2 = z^2$\n\n```python\nprint("hello")\n```',
        );
      await page.locator(".csdn-preview-pane .preview .katex").waitFor();
      assert.equal(
        await page.getByRole("button", { name: "组件画布", exact: true }).count(),
        0,
        "编辑区不提供写作方式切换",
      );
      assert.equal(
        await page.locator(".csdn-brand-mark").innerText(),
        "CSDN",
        "技术博客使用 CSDN 风格工作区",
      );
      await page.getByRole("button", { name: "保存", exact: true }).click();
      await page.getByText("已保存 · v1", { exact: true }).waitFor();
      await page.getByRole("button", { name: "保留快照", exact: true }).click();
      await page.getByRole("button", { name: "版本", exact: true }).click();
      await page.getByRole("button", { name: "载入为修改稿" }).waitFor();
      await page.getByRole("button", { name: "关闭 ×", exact: true }).click();
      await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({
        path: join(project, "test-results/yanshan-editor.png"),
        fullPage: true,
      });
      await nav("内容库");
      await page.getByRole("button", { name: /砚山验收文章/ }).click();
      assert.equal(
        await page.getByLabel("正文源码", { exact: true }).inputValue(),
        '## 可理解的公式\n\n$x^2 + y^2 = z^2$\n\n```python\nprint("hello")\n```',
      );
    });
    await t.test("冲突保留本地修改，并允许核对和载入最新稿", async () => {
      await page.evaluate(async () => {
        const headers = {
          Authorization: `Bearer ${sessionStorage.getItem("wkn-session")}`,
          "Content-Type": "application/json",
        };
        const state = await (await fetch("/api/v1/state", { headers })).json();
        const doc = state.documents.find((d) => d.title === "砚山验收文章");
        const response = await fetch(`/api/v1/documents/${doc.id}`, {
          method: "PUT",
          headers,
          body: JSON.stringify({
            ...doc,
            body: "另一个窗口保存的新稿",
            expectedVersion: doc.version,
          }),
        });
        if (!response.ok) throw new Error("模拟另一处保存失败");
      });
      await page
        .getByLabel("正文源码", { exact: true })
        .fill("当前窗口未保存的修改");
      await page.getByRole("button", { name: "保存", exact: true }).click();
      const modal = page.getByRole("dialog", { name: "文档版本冲突" });
      await modal.waitFor();
      await modal.getByText(/已保存版本 ·/).click();
      await modal.getByText(/另一个窗口保存的新稿/).waitFor();
      assert.equal(
        await page.getByLabel("正文源码", { exact: true }).inputValue(),
        "当前窗口未保存的修改",
      );
      await modal.getByRole("button", { name: "继续保留本地稿" }).click();
      await page.getByRole("button", { name: "保存", exact: true }).click();
      await modal.getByRole("button", { name: "载入最新稿" }).click();
      assert.equal(
        await page.getByLabel("正文源码", { exact: true }).inputValue(),
        "另一个窗口保存的新稿",
      );
    });
    await t.test("Markdown 工具栏、大纲、可切换背景与保存重开", async () => {
      await newArticle();
      await page.getByLabel("文档标题", { exact: true }).fill("格式工具栏验收");
      const source =
        "## 研究问题\n\n保留 **强调** 与 $x$ 的段落。\n\n$$\nx^2\n$$\n\n```mermaid\nflowchart LR\n A-->B\n```\n\n| 指标 | 值 |\n| --- | --- |\n| loss | 0.1 |\n";
      const editor = page.getByLabel("正文源码", { exact: true });
      await editor.click();
      await page.getByRole("button", { name: "加粗", exact: true }).click();
      assert.match(await editor.inputValue(), /\*\*加粗\*\*/);
      await editor.fill(source);
      await page
        .locator(".csdn-preview-pane .preview h2")
        .getByText("研究问题", { exact: true })
        .waitFor();
      await page.getByLabel("添加文章标签", { exact: true }).fill("验收标签");
      await page.keyboard.press("Enter");
      await page.locator(".csdn-tag").getByText("验收标签").waitFor();
      await page.getByRole("button", { name: "切换预览", exact: true }).click();
      assert.equal(
        await page.locator(".csdn-preview-pane").count(),
        0,
        "预览可以收起",
      );
      await page.getByRole("button", { name: "切换预览", exact: true }).click();
      await page.locator(".csdn-preview-pane").waitFor();
      const sourceBefore = await page
        .locator(".csdn-canvas .source-pane")
        .evaluate((el) => el.getBoundingClientRect().width);
      const splitter = await page.locator(".csdn-splitter").boundingBox();
      await page.mouse.move(splitter.x + splitter.width / 2, splitter.y + 140);
      await page.mouse.down();
      await page.mouse.move(
        splitter.x + splitter.width / 2 + 110,
        splitter.y + 140,
        { steps: 6 },
      );
      await page.mouse.up();
      const sourceAfter = await page
        .locator(".csdn-canvas .source-pane")
        .evaluate((el) => el.getBoundingClientRect().width);
      assert.ok(sourceAfter > sourceBefore + 60, "拖动分隔条可以加宽编辑区");
      assert.equal(
        await page.locator(".md-toolbar").evaluate(
          (el) => el.scrollWidth > el.clientWidth,
        ),
        false,
        "工具栏不出现横向滚动条",
      );
      assert.equal(
        await page.getByRole("button", { name: "组件画布", exact: true }).count(),
        0,
        "编辑区不显示写作方式切换",
      );
      await page.getByRole("button", { name: "大纲", exact: true }).click();
      await page.locator(".md-outline-item").first().waitFor();
      await page.getByRole("button", { name: "大纲", exact: true }).click();
      await page.getByRole("button", { name: "切换背景", exact: true }).click();
      await page.getByRole("menuitemradio", { name: "宣纸" }).click();
      assert.equal(
        await page.locator(".editor-page").getAttribute("data-editor-bg"),
        "warm",
      );
      assert.equal(
        await page.evaluate(() =>
          localStorage.getItem("wkn-editor-background"),
        ),
        "warm",
      );
      await page.getByRole("button", { name: "保存", exact: true }).click();
      await page.getByText("已保存 · v1", { exact: true }).waitFor();
      await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({
        path: join(project, "test-results/yanshan-canvas-desktop.png"),
        fullPage: true,
      });
      await nav("内容库");
      await page.getByRole("button", { name: /格式工具栏验收/ }).click();
      assert.equal(await editor.inputValue(), source);
      await page.locator(".csdn-tag").getByText("验收标签").waitFor();
      assert.equal(
        await page.locator(".editor-page").getAttribute("data-editor-bg"),
        "warm",
        "背景选择跨文档保留",
      );
      await page.setViewportSize({ width: 375, height: 812 });
      assert.equal(
        await page.locator(".sidebar").count(),
        0,
        "编辑区隐藏侧栏导航",
      );
      assert.equal(
        await page.locator(".md-toolbar").evaluate(
          (el) => el.scrollWidth > el.clientWidth,
        ),
        false,
        "移动端工具栏不出现横向滚动条",
      );
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      );
      await page.screenshot({
        path: join(project, "test-results/yanshan-canvas-mobile.png"),
        fullPage: true,
      });
      await page.setViewportSize({ width: 1440, height: 1000 });
    });
    await t.test("随笔富文本排版：加粗、字体字号、排版设置与保存重开", async () => {
      await nav("首页");
      await page.locator(".new-content-button").click();
      await page
        .getByRole("dialog", { name: "新建内容", exact: true })
        .getByRole("button", { name: /^随笔/ })
        .click();
      await page.getByLabel("文档标题", { exact: true }).fill("富文本排版验收");
      const surface = page.getByRole("textbox", {
        name: "随笔正文",
        exact: true,
      });
      await surface.click();
      await page.keyboard.type("第一段：记录一个想法。");
      await page.keyboard.press("Enter");
      await page.keyboard.type("第二段：慢慢展开。");
      assert.equal(
        await surface.innerHTML(),
        "<p>第一段：记录一个想法。</p><p>第二段：慢慢展开。</p>",
      );
      await page.keyboard.press("Control+a");
      await page.getByRole("button", { name: "加粗", exact: true }).click();
      assert.equal(
        await surface.locator("p > b").count(),
        2,
        "跨段落选区加粗后每个段落各自包一层",
      );
      await page.keyboard.press("Control+a");
      await page.getByLabel("字体", { exact: true }).selectOption("kai");
      await page.keyboard.press("Control+a");
      await page.getByLabel("字号", { exact: true }).selectOption("18");
      const formatted = await surface.innerHTML();
      assert.match(formatted, /font-family:/);
      assert.match(formatted, /font-size:\s*18px/);
      await page.getByRole("button", { name: "排版", exact: true }).click();
      await page.getByLabel("正文字体", { exact: true }).selectOption("serif");
      await page.getByLabel("正文字号", { exact: true }).selectOption("17");
      await page.getByLabel("行距", { exact: true }).selectOption("2.1");
      await page.getByLabel("页宽", { exact: true }).selectOption("wide");
      await page.getByRole("button", { name: "排版", exact: true }).click();
      assert.equal(await surface.getAttribute("data-font"), "serif");
      assert.equal(await surface.getAttribute("data-size"), "17");
      assert.equal(await surface.getAttribute("data-line-height"), "2.1");
      assert.equal(
        await page.locator(".rich-paper").getAttribute("data-width"),
        "wide",
      );
      assert.equal(
        await page.locator(".csdn-preview-pane").count(),
        0,
        "随笔只输出文字，不显示分栏预览",
      );
      assert.equal(
        await page.locator(".rich-toolbar").evaluate(
          (el) => el.scrollWidth > el.clientWidth,
        ),
        false,
        "随笔工具栏不出现横向滚动条",
      );
      await page.getByRole("button", { name: "保存", exact: true }).click();
      await page.getByText("已保存 · v1", { exact: true }).waitFor();
      await page.screenshot({
        path: join(project, "test-results/yanshan-rich-note.png"),
      });
      await nav("内容库");
      await page.getByRole("button", { name: /富文本排版验收/ }).click();
      const reopened = page.getByRole("textbox", {
        name: "随笔正文",
        exact: true,
      });
      const restored = await reopened.innerHTML();
      assert.match(restored, /第一段：记录一个想法。/);
      assert.match(restored, /<b[^>]*>/);
      assert.match(restored, /font-family:/);
      assert.match(restored, /font-size:\s*18px/);
      assert.equal(await reopened.getAttribute("data-font"), "serif");
      assert.equal(await reopened.getAttribute("data-size"), "17");
      assert.equal(await reopened.getAttribute("data-line-height"), "2.1");
      assert.equal(
        await page.locator(".rich-paper").getAttribute("data-width"),
        "wide",
        "排版设置随文档保存并在重开后恢复",
      );
      await page.setViewportSize({ width: 375, height: 812 });
      assert.equal(
        await page.locator(".sidebar").count(),
        0,
        "随笔编辑区隐藏侧栏导航",
      );
      assert.equal(
        await page.locator(".rich-toolbar").evaluate(
          (el) => el.scrollWidth > el.clientWidth,
        ),
        false,
        "移动端随笔工具栏不出现横向滚动条",
      );
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      );
      await page.screenshot({
        path: join(project, "test-results/yanshan-rich-note-mobile.png"),
      });
      await page.setViewportSize({ width: 1440, height: 1000 });
    });
    await t.test("论文三层笔记与 PDF 资源", async () => {
      await nav("阅读区");
      await page.getByRole("button", { name: "记录论文" }).click();
      await page
        .getByLabel("文档标题", { exact: true })
        .fill("Attention 论文阅读笔记");
      await page
        .locator(".reader-notes-heading")
        .getByRole("button", { name: "分层笔记", exact: true })
        .click();
      await page
        .getByRole("textbox", { name: "论文分层笔记", exact: true })
        .fill("研究问题：如何理解注意力机制？");
      await page.getByRole("button", { name: "二 · 结构" }).click();
      await page
        .getByRole("textbox", { name: "论文分层笔记", exact: true })
        .fill("方法、实验、局限。");
      await page
        .getByRole("button", { name: "保存分层笔记", exact: true })
        .click();
      await page.getByText("已保存 · v1", { exact: true }).waitFor();
      await page.getByLabel("导入 PDF 原文", { exact: true }).setInputFiles({
        name: "paper.pdf",
        mimeType: "application/pdf",
        buffer: createReaderPdf(),
      });
      await page.locator(".pdf-page .textLayer span").first().waitFor();
      await page.getByText("已保存 · v2", { exact: true }).waitFor();
      await nav("阅读区");
      await page
        .getByRole("button", { name: /Attention 论文阅读笔记/ })
        .click();
      await page
        .locator(".paper-summary-body")
        .getByText("研究问题：如何理解注意力机制？", { exact: true })
        .waitFor();
      await page
        .locator(".reader-notes-heading")
        .getByRole("button", { name: "分层笔记", exact: true })
        .click();
      assert.equal(
        await page
          .getByRole("textbox", { name: "论文分层笔记", exact: true })
          .inputValue(),
        "研究问题：如何理解注意力机制？",
      );
      await page.getByRole("button", { name: "二 · 结构" }).click();
      assert.equal(
        await page
          .getByRole("textbox", { name: "论文分层笔记", exact: true })
          .inputValue(),
        "方法、实验、局限。",
      );
      await page
        .getByRole("button", { name: "关闭分层笔记", exact: true })
        .click();
      await page.locator(".pdf-page .textLayer span").first().waitFor();
      assert.equal(await page.locator(".pdf-page canvas").count(), 1);
      assert.match(
        await page.locator(".pdf-page-controls").innerText(),
        /\/ 3/,
      );
    });
    await t.test("编辑器插入图解，保存与重开", async () => {
      // 绘图能力已并入文章编辑器，不再是独立导航。
      await nav("编辑区");
      await page.getByRole("button", { name: /技术博客/ }).click();
      await page.getByLabel("文档标题", { exact: true }).fill("模型训练流程图");
      await page.getByRole("button", { name: "插入图解", exact: true }).click();
      assert.match(
        await page.getByLabel("正文源码", { exact: true }).inputValue(),
        /```mermaid\nflowchart LR/,
      );
      await page.getByRole("button", { name: "保存", exact: true }).click();
      await page.getByText("已保存 · v1", { exact: true }).waitFor();
      await nav("内容库");
      await page.getByRole("button", { name: /模型训练流程图/ }).click();
      assert.match(
        await page.getByLabel("正文源码", { exact: true }).inputValue(),
        /```mermaid\nflowchart LR/,
      );
      await page.screenshot({
        path: join(project, "test-results/yanshan-diagram.png"),
        fullPage: true,
      });
    });
    await t.test("编辑器写作辅助：手动结果归档", async () => {
      // AI 能力已并入编辑器，不再是独立导航。
      await nav("编辑区");
      await page.getByRole("button", { name: /随笔/ }).click();
      await page.getByLabel("文档标题", { exact: true }).fill("段落学术润色");
      await page.getByRole("button", { name: "写作辅助", exact: true }).click();
      await page
        .getByLabel("导入结果", { exact: true })
        .fill("人工粘贴的结果，不是自动调用。");
      await page.getByRole("button", { name: "保存记录", exact: true }).click();
      await page.getByText("辅助记录已保存", { exact: true }).waitFor();
    });
    await t.test("编辑器添加资源", async () => {
      await page.locator(".editor-tools input[type=file]").first().setInputFiles({
        name: "editor-upload.md",
        mimeType: "text/markdown",
        buffer: Buffer.from("# 编辑器内上传"),
      });
      await page.getByText("editor-upload.md", { exact: false }).first().waitFor();
    });
    await t.test("断连反馈与平板布局", async () => {
      await nav("首页");
      await page.route("**/api/v1/state", (route) => route.abort("failed"));
      await page.getByRole("button", { name: "刷新数据", exact: true }).click();
      await page.locator(".connection-banner").waitFor();
      await page.unroute("**/api/v1/state");
      await page
        .locator(".connection-banner")
        .getByRole("button", { name: /重新连接/ })
        .click();
      await page.locator(".connection-banner").waitFor({ state: "hidden" });
      for (const width of [1024, 768]) {
        await page.setViewportSize({ width, height: 1000 });
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth > innerWidth,
          ),
          false,
          width + "px 首页不应溢出",
        );
        await page.screenshot({
          path: join(project, "test-results/yanshan-" + width + ".png"),
          fullPage: true,
        });
      }
      await page.setViewportSize({ width: 1440, height: 1000 });
    });
    await t.test("会话、主题、手机导航与横向溢出", async () => {
      await page.getByRole("button", { name: "切换主题", exact: true }).click();
      assert.equal(
        await page.locator("html").getAttribute("data-theme"),
        "dark",
      );
      await page.reload();
      await page.locator(".overview-intro").waitFor();
      await page.screenshot({
        path: join(project, "test-results/yanshan-overview-dark.png"),
        fullPage: true,
      });
      assert.equal(
        await page.locator("html").getAttribute("data-theme"),
        "dark",
      );
      await page.getByRole("button", { name: "切换主题", exact: true }).click();
      await page.setViewportSize({ width: 375, height: 812 });
      for (const name of [
        "首页",
        "内容库",
        "编辑区",
        "阅读区",
        "日程表",
        "设置",
      ]) {
        await nav(name);
        await page.waitForTimeout(100);
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth > innerWidth,
          ),
          false,
          name + " 不应横向溢出",
        );
      }
      await nav("首页");
      await page.waitForFunction(
        () =>
          document.querySelector(".sidebar").getBoundingClientRect().right <= 1,
      );
      await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({
        path: join(project, "test-results/yanshan-mobile.png"),
        fullPage: true,
      });
      const anonymous = await browser.newContext();
      const guest = await anonymous.newPage();
      await guest.goto(new URL("/", url).href);
      await guest
        .getByRole("heading", { name: "从你的书斋入口进入" })
        .waitFor();
      await anonymous.close();
      assert.deepEqual(errors, []);
    });
  },
);
