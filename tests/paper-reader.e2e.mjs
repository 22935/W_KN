import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm, mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { chromium, expect as baseExpect } from "@playwright/test";
import { createReaderPdf } from "./helpers/paper-fixture.mjs";

const expect = baseExpect.configure({ timeout: 20000 });
const project = fileURLToPath(new URL("../", import.meta.url));
test(
  "论文阅读工作区：真实 PDF、笔记、书签、冲突与响应布局",
  { timeout: 240000 },
  async (t) => {
    const root = await mkdtemp(join(tmpdir(), "yanshan-reader-ui-"));
    await mkdir(join(root, "src/content/posts"), { recursive: true });
    const child = spawn(
      process.execPath,
      [join(project, "apps/api/server.mjs")],
      {
        env: { ...process.env, WKN_PROJECT_ROOT: root, STUDIO_PORT: "0" },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    let browser;
    t.after(async () => {
      await browser?.close();
      child.kill();
      if (child.exitCode === null)
        await new Promise((resolve) => child.once("exit", resolve));
      await rm(root, { recursive: true, force: true });
    });
    const url = await new Promise((resolve, reject) => {
      let output = "";
      const timer = setTimeout(
        () => reject(new Error("阅读验收服务启动超时")),
        60000,
      );
      child.stdout.on("data", (chunk) => {
        output += chunk;
        const match = output.match(
          /http:\/\/127\.0\.0\.1:\d+\/#token=[a-f0-9]+/,
        );
        if (match) {
          clearTimeout(timer);
          resolve(match[0]);
        }
      });
      child.stderr.on("data", (chunk) => {
        output += chunk;
      });
      child.once("exit", (code) => {
        clearTimeout(timer);
        reject(new Error("服务退出 " + code));
      });
    });
    try {
      browser = await chromium.launch({ channel: "chrome", headless: true });
    } catch {
      browser = await chromium.launch({ headless: true });
    }
    const context = await browser.newContext({
      viewport: { width: 1600, height: 1000 },
      acceptDownloads: true,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(60000);
    const errors = [];
    const writes = [];
    page.on("response", async (response) => {
      const request = response.request();
      if (
        request.url().includes("/api/v1/documents") &&
        ["POST", "PUT"].includes(request.method())
      ) {
        const payload = request.postDataJSON();
        const result = await response.json().catch(() => ({}));
        writes.push({
          method: request.method(),
          status: response.status(),
          expected: payload.expectedVersion,
          version: result.version,
        });
      }
    });
    const failedPdfAssets = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("response", (response) => {
      if (
        /\/pdfjs\/|pdf\.worker/.test(response.url()) &&
        response.status() >= 400
      )
        failedPdfAssets.push(
          response.status() + " " + new URL(response.url()).pathname,
        );
    });
    page.on("dialog", (dialog) => dialog.accept());
    await mkdir(join(project, "test-results"), { recursive: true });
    await page.goto(url);
    await page.getByRole("heading", { name: /你好，研究者/ }).waitFor();
    const api = async (path, method = "GET", body) =>
      page.evaluate(
        async ({ path, method, body }) => {
          const response = await fetch("/api/v1" + path, {
            method,
            headers: {
              Authorization: "Bearer " + sessionStorage.getItem("wkn-session"),
              ...(body === undefined
                ? {}
                : { "Content-Type": "application/json" }),
            },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          });
          const data = await response.json();
          if (!response.ok)
            throw new Error(response.status + " " + JSON.stringify(data));
          return data;
        },
        { path, method, body },
      );
    const nav = async () => {
      if (
        await page
          .getByRole("button", { name: "打开导航", exact: true })
          .isVisible()
      )
        await page
          .getByRole("button", { name: "打开导航", exact: true })
          .click();
      await page
        .locator(".sidebar")
        .getByRole("button", { name: /阅读区/ })
        .click();
    };
    const ready = async () => {
      await page.locator(".pdf-page .textLayer span").first().waitFor();
      await expect(page.locator(".pdf-rendering")).toHaveCount(0);
    };
    const save = async () => {
      await page.getByRole("button", { name: "保存", exact: true }).click();
      await expect(page.locator(".paper-save-indicator")).toContainText(
        "已保存",
      );
    };
    let failed = false;
    const scenario = (name, callback) =>
      t.test(name, async (sub) => {
        if (failed) {
          sub.skip("前置流程未通过");
          return;
        }
        try {
          await callback();
        } catch (error) {
          failed = true;
          console.error("Document write versions", JSON.stringify(writes));
          await page.screenshot({
            path: join(project, "test-results/reader-failure.png"),
            fullPage: true,
          });
          throw error;
        }
      });
    let docId;
    await scenario("新建、分层笔记与真实 PDF 导入", async () => {
      await nav();
      await page.getByRole("button", { name: "记录论文", exact: true }).click();
      await expect(
        page.getByRole("heading", { name: "翻开一篇论文，开始新的理解" }),
      ).toBeVisible();
      await page
        .getByLabel("文档标题", { exact: true })
        .fill("Dynamic Mode Decomposition for Complex Systems");
      await page.getByRole("button", { name: "分层笔记", exact: true }).click();
      await page
        .getByRole("textbox", { name: "论文分层笔记", exact: true })
        .fill("本地验收资料：记录研究问题、方法与局限。");
      await page
        .getByRole("button", { name: "二 · 结构", exact: true })
        .click();
      await page
        .getByRole("textbox", { name: "论文分层笔记", exact: true })
        .fill("结构笔记：比较建模假设和适用范围。");
      await page
        .getByRole("button", { name: "保存分层笔记", exact: true })
        .click();
      await expect(
        page.getByRole("dialog", { name: "论文分层笔记", exact: true }),
      ).toHaveCount(0);
      await expect(
        page.getByLabel("导入 PDF 原文", { exact: true }),
      ).toBeEnabled();
      await page.getByLabel("导入 PDF 原文", { exact: true }).setInputFiles({
        name: "reader-verification.pdf",
        mimeType: "application/pdf",
        buffer: createReaderPdf(),
      });
      await ready();
      await expect(page.locator(".pdf-page-controls")).toContainText("/ 3");
      await expect(page.locator(".paper-outline")).toContainText("Methodology");
      const state = await api("/state");
      const doc = state.documents.find(
        (item) =>
          item.title === "Dynamic Mode Decomposition for Complex Systems",
      );
      assert.ok(doc);
      docId = doc.id;
      assert.equal(
        doc.metadata.structure,
        "结构笔记：比较建模假设和适用范围。",
      );
    });
    await scenario("翻页、真实目录、全文查找、缩放与旋转", async () => {
      await page.getByRole("button", { name: "下一页", exact: true }).click();
      await expect(page.getByLabel("PDF 页码", { exact: true })).toHaveValue(
        "2",
      );
      await ready();
      await page.getByRole("button", { name: "上一页", exact: true }).click();
      await page
        .getByRole("button", { name: "查找 PDF 文字", exact: true })
        .click();
      await page.getByLabel("查找 PDF 内容", { exact: true }).fill("Koopman");
      await page.getByRole("button", { name: "查找", exact: true }).click();
      await page
        .locator(".pdf-find-results")
        .getByRole("button", { name: /第 2 页/ })
        .click();
      await expect(page.getByLabel("PDF 页码", { exact: true })).toHaveValue(
        "2",
      );
      await expect(
        page.locator(".textLayer [data-match=true]").first(),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "关闭 PDF 查找", exact: true })
        .click();
      await page.locator(".pdf-zoom select").selectOption("1.25");
      await ready();
      await page.getByRole("button", { name: "旋转页面", exact: true }).click();
      await expect
        .poll(() =>
          page
            .locator(".pdf-page canvas")
            .evaluate((canvas) => canvas.width > canvas.height),
        )
        .toBe(true);
      for (let index = 0; index < 3; index++)
        await page
          .getByRole("button", { name: "旋转页面", exact: true })
          .click();
      await page.locator(".pdf-zoom select").selectOption("fit");
      await ready();
    });
    await scenario("文本选区摘录、页码笔记、编辑与定位", async () => {
      await expect(page.locator(".textLayer")).toContainText("Koopman");
      await page.locator(".textLayer").evaluate((layer) => {
        const span = [...layer.querySelectorAll("span")].find((item) =>
          item.textContent.includes("Koopman"),
        );
        const range = document.createRange();
        range.selectNodeContents(span);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        layer.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
      });
      await page
        .getByRole("button", { name: "摘录为笔记", exact: true })
        .click();
      await expect(page.locator(".paper-source-quote")).toContainText(
        "Koopman",
      );
      await page
        .getByLabel("笔记标题", { exact: true })
        .fill("关于方法创新的理解");
      await page
        .getByLabel("笔记内容", { exact: true })
        .fill("验证 **Koopman** 方法的建模假设，保留与原文的页码关系。");
      await page.getByLabel("笔记标签", { exact: true }).fill("方法, DMD");
      await page.getByRole("button", { name: "陶土标记", exact: true }).click();
      await page.getByRole("button", { name: "保存笔记", exact: true }).click();
      await page
        .getByRole("button", {
          name: "编辑笔记：关于方法创新的理解",
          exact: true,
        })
        .click();
      await page
        .getByLabel("笔记内容", { exact: true })
        .fill("验证 **Koopman** 方法的建模假设，补充适用范围与局限。");
      await page.getByRole("button", { name: "保存笔记", exact: true }).click();
      const doc = await api("/documents/" + docId);
      assert.equal(doc.metadata.reader.notes[0].page, 2);
      assert.equal(
        doc.metadata.reader.notes[0].assetId,
        doc.metadata.reader.pdfAssetId,
      );
      assert.match(doc.metadata.reader.notes[0].quote, /Koopman/);
      await page
        .locator(".paper-note-card")
        .filter({ hasText: "关于方法创新" })
        .getByRole("button", { name: "第 2 页", exact: true })
        .click();
      await expect(page.getByLabel("PDF 页码", { exact: true })).toHaveValue(
        "2",
      );
    });
    await scenario("书签、收藏、文献信息与重开", async () => {
      await page
        .locator(".reader-navigation")
        .getByRole("tab", { name: /^书签/ })
        .click();
      await page
        .getByRole("button", { name: "添加当前页书签", exact: true })
        .click();
      await page.getByLabel("书签名称", { exact: true }).fill("回看方法假设");
      await page.getByRole("button", { name: "保存书签", exact: true }).click();
      await expect(page.locator(".reader-bookmark-row")).toContainText(
        "回看方法假设",
      );
      await page.getByRole("button", { name: "收藏文献", exact: true }).click();
      await expect(
        page.getByRole("button", { name: "取消收藏", exact: true }),
      ).toHaveAttribute("aria-pressed", "true");
      await page
        .getByRole("button", { name: "编辑文献信息", exact: true })
        .click();
      const dialog = page.getByRole("dialog", {
        name: "文献信息",
        exact: true,
      });
      await dialog
        .getByLabel("作者", { exact: true })
        .fill("Reader Test; Research Notes");
      await dialog.getByLabel("年份", { exact: true }).fill("2026");
      await dialog
        .getByLabel("出版物", { exact: true })
        .fill("Local Verification Fixture");
      await dialog
        .getByLabel("文献标签", { exact: true })
        .fill("DMD, 阅读验收");
      await dialog
        .getByRole("button", { name: "保存文献信息", exact: true })
        .click();
      await expect(
        page.getByRole("dialog", { name: "文献信息", exact: true }),
      ).toHaveCount(0);
      await expect(page.locator(".paper-save-indicator")).toContainText(
        "已保存",
      );
      await nav();
      await page.getByRole("button", { name: "我的收藏", exact: true }).click();
      await page
        .getByRole("button", { name: /Dynamic Mode Decomposition/ })
        .click();
      await ready();
      await expect(
        page.getByRole("button", { name: "取消收藏", exact: true }),
      ).toBeVisible();
      await expect(page.locator(".paper-summary-body")).toContainText(
        "本地验收资料",
      );
      await expect(page.locator(".paper-notes-list")).toContainText(
        "关于方法创新",
      );
      await expect(page.getByLabel("PDF 页码", { exact: true })).toHaveValue(
        "2",
      );
    });
    await scenario("页内绘制批注、自动保存、重开回显与删除", async () => {
      await page.getByLabel("PDF 页码", { exact: true }).fill("1");
      await page.getByLabel("PDF 页码", { exact: true }).press("Enter");
      await ready();
      await page.locator(".pdf-viewport").evaluate((element) => {
        element.scrollTop = 0;
      });
      const ink = page.locator(".pdf-ink-layer");
      await ink.waitFor();
      const box = await ink.boundingBox();
      assert.ok(box && box.width > 100 && box.height > 200, "批注图层随页面渲染");
      const drag = async (from, to) => {
        await page.mouse.move(
          box.x + box.width * from[0],
          box.y + box.height * from[1],
        );
        await page.mouse.down();
        await page.mouse.move(
          box.x + box.width * to[0],
          box.y + box.height * to[1],
          { steps: 6 },
        );
        await page.mouse.up();
      };
      await page.getByRole("button", { name: "画笔", exact: true }).click();
      await expect(
        page.getByRole("button", { name: "画笔", exact: true }),
      ).toHaveAttribute("aria-pressed", "true");
      await drag([0.18, 0.04], [0.42, 0.11]);
      await expect(
        page.locator('.pdf-ink-layer .pdf-annotation[data-kind="pen"]'),
      ).toHaveCount(1);
      await page.getByRole("button", { name: "高亮", exact: true }).click();
      await page.getByRole("button", { name: "红色批注", exact: true }).click();
      await drag([0.18, 0.13], [0.5, 0.15]);
      await expect(
        page.locator('.pdf-ink-layer .pdf-annotation[data-kind="highlight"]'),
      ).toHaveCount(1);
      await page.getByRole("button", { name: "框选", exact: true }).click();
      await drag([0.55, 0.04], [0.8, 0.1]);
      await expect(
        page.locator('.pdf-ink-layer .pdf-annotation[data-kind="rect"]'),
      ).toHaveCount(1);
      await page.getByRole("button", { name: "箭头", exact: true }).click();
      await drag([0.55, 0.12], [0.8, 0.17]);
      await expect(
        page.locator('.pdf-ink-layer .pdf-annotation[data-kind="arrow"]'),
      ).toHaveCount(1);
      await page.getByRole("button", { name: "文字", exact: true }).click();
      await page.mouse.click(
        box.x + box.width * 0.2,
        box.y + box.height * 0.2,
      );
      await page.getByLabel("批注文字", { exact: true }).fill("重点：方法假设");
      await page
        .getByRole("button", { name: "保存批注文字", exact: true })
        .click();
      await expect(
        page.locator('.pdf-ink-layer .pdf-annotation[data-kind="text"]'),
      ).toHaveCount(1);
      await expect(page.locator(".pdf-ink-layer text")).toContainText(
        "重点：方法假设",
      );
      await expect
        .poll(async () => {
          const doc = await api("/documents/" + docId);
          return doc.metadata.reader.annotations.length;
        })
        .toBe(5);
      const saved = await api("/documents/" + docId);
      const marks = saved.metadata.reader.annotations;
      assert.deepEqual(
        [...new Set(marks.map((item) => item.kind))].sort(),
        ["arrow", "highlight", "pen", "rect", "text"],
      );
      for (const mark of marks) {
        assert.equal(mark.assetId, saved.metadata.reader.pdfAssetId);
        assert.equal(mark.page, 1);
        assert.ok(mark.strokeWidth > 0 && mark.strokeWidth <= 0.03);
        for (const [x, y] of mark.points)
          assert.ok(x >= 0 && x <= 1 && y >= 0 && y <= 1, "批注坐标为归一化值");
      }
      assert.equal(
        marks.find((item) => item.kind === "text").text,
        "重点：方法假设",
      );
      assert.ok(saved.assetIds.includes(saved.metadata.reader.pdfAssetId));
      await expect(page.locator(".paper-save-indicator")).toContainText(
        "已保存",
      );
      await page
        .locator(".reader-right")
        .getByRole("tab", { name: /^批注/ })
        .click();
      await expect(page.locator(".paper-annotation-list")).toContainText(
        "重点：方法假设",
      );
      await expect(page.locator(".paper-annotation-card")).toHaveCount(5);
      const removeArrow = page.getByRole("button", {
        name: "删除批注：箭头标记",
        exact: true,
      });
      await expect(removeArrow).toBeEnabled();
      await removeArrow.click();
      await expect(page.locator(".paper-annotation-card")).toHaveCount(4);
      await expect
        .poll(async () => {
          const doc = await api("/documents/" + docId);
          return doc.metadata.reader.annotations.length;
        })
        .toBe(4);
      await expect(page.locator(".paper-save-indicator")).toContainText(
        "已保存",
      );
      await page
        .getByRole("button", { name: "选择", exact: true })
        .click();
      await page.getByRole("button", { name: "旋转页面", exact: true }).click();
      await ready();
      await expect(page.locator(".pdf-ink-layer .pdf-annotation")).toHaveCount(
        4,
      );
      for (let index = 0; index < 3; index++)
        await page
          .getByRole("button", { name: "旋转页面", exact: true })
          .click();
      await ready();
      await page.locator(".pdf-zoom select").selectOption("1.25");
      await ready();
      await expect(page.locator(".pdf-ink-layer .pdf-annotation")).toHaveCount(
        4,
      );
      await page.locator(".pdf-zoom select").selectOption("fit");
      await ready();
      await page.locator(".pdf-viewport").evaluate((element) => {
        element.scrollTop = 0;
      });
      await page.screenshot({
        path: join(project, "test-results/yanshan-paper-annotations.png"),
        fullPage: true,
      });
      await nav();
      await page.getByRole("button", { name: "我的收藏", exact: true }).click();
      await page
        .getByRole("button", { name: /Dynamic Mode Decomposition/ })
        .click();
      await ready();
      await expect(page.getByLabel("PDF 页码", { exact: true })).toHaveValue(
        "1",
      );
      await expect(page.locator(".pdf-ink-layer .pdf-annotation")).toHaveCount(
        4,
      );
      await expect(page.locator(".pdf-ink-layer text")).toContainText(
        "重点：方法假设",
      );
      await page
        .locator(".reader-right")
        .getByRole("tab", { name: /^批注/ })
        .click();
      await expect(page.locator(".paper-annotation-card")).toHaveCount(4);
    });
    await scenario("手动翻译归档与三种下载", async () => {
      await page
        .locator(".reader-right")
        .getByRole("tab", { name: "翻译", exact: true })
        .click();
      await expect(
        page.getByText("手动翻译 · 尚未连接模型", { exact: true }),
      ).toBeVisible();
      await page
        .getByLabel("待翻译原文", { exact: true })
        .fill("Interpret the assumptions before applying the method.");
      await page
        .getByLabel("手动翻译结果", { exact: true })
        .fill("在应用方法之前，先理解其假设。");
      await page
        .getByRole("button", { name: "保存为翻译笔记", exact: true })
        .click();
      await page.getByRole("button", { name: "保存笔记", exact: true }).click();
      await expect(
        page.getByRole("dialog", { name: "添加阅读笔记", exact: true }),
      ).toHaveCount(0);
      await expect(page.locator(".paper-notes-list")).toContainText(
        "先理解其假设",
      );
      const download = async (name) => {
        await page.locator(".paper-export-menu summary").click();
        const pending = page.waitForEvent("download");
        await page.getByRole("button", { name, exact: true }).click();
        const file = await pending;
        return readFile(await file.path());
      };
      const markdown = (await download("导出阅读笔记")).toString();
      assert.match(markdown, /Koopman/);
      assert.match(markdown, /先理解其假设/);
      assert.match(markdown, /页内绘制批注/);
      assert.match(markdown, /重点：方法假设/);
      const csl = JSON.parse((await download("导出 CSL-JSON 引用")).toString());
      assert.equal(
        csl[0].title,
        "Dynamic Mode Decomposition for Complex Systems",
      );
      assert.equal(csl[0].author[0].literal, "Reader Test");
      assert.ok(
        (await download("下载 PDF 原文"))
          .subarray(0, 5)
          .equals(Buffer.from("%PDF-")),
      );
      await page
        .locator(".reader-navigation")
        .getByRole("tab", { name: "目录", exact: true })
        .click();
      await page
        .locator(".paper-outline")
        .getByRole("button", { name: /Introduction/ })
        .click();
      await ready();
      await page.locator(".reader-right-scroll").evaluate((element) => {
        element.scrollTop = 0;
      });
      if (
        await page
          .getByRole("button", { name: "关闭提示", exact: true })
          .isVisible()
      )
        await page
          .getByRole("button", { name: "关闭提示", exact: true })
          .click();
      await page.screenshot({
        path: join(project, "test-results/yanshan-paper-reader-desktop.png"),
        fullPage: true,
      });
    });
    await scenario("版本冲突保留本地笔记，支持显式另存副本", async () => {
      const latest = await api("/documents/" + docId);
      await api("/documents/" + docId, "PUT", {
        ...latest,
        title: latest.title + " — external",
        expectedVersion: latest.version,
      });
      await page
        .getByRole("button", {
          name: "编辑笔记：关于方法创新的理解",
          exact: true,
        })
        .click();
      await page
        .getByLabel("笔记内容", { exact: true })
        .fill("本地冲突稿：这段理解必须被保留下来。");
      await page.getByRole("button", { name: "保存笔记", exact: true }).click();
      await page
        .getByRole("dialog", { name: "阅读文献版本冲突", exact: true })
        .waitFor();
      assert.doesNotMatch(
        (await api("/documents/" + docId)).metadata.reader.notes[0].content,
        /本地冲突稿/,
      );
      await page
        .getByRole("button", { name: "保留为副本", exact: true })
        .click();
      await expect(
        page.getByRole("dialog", { name: "阅读文献版本冲突", exact: true }),
      ).toHaveCount(0);
      await expect(page.locator(".paper-notes-list")).toContainText(
        "本地冲突稿",
      );
      const state = await api("/state");
      assert.ok(
        state.documents.some(
          (doc) =>
            doc.title.endsWith("（副本）") &&
            doc.metadata.reader.notes.some((note) =>
              note.content.includes("本地冲突稿"),
            ),
        ),
      );
    });
    await scenario("深色、平板、手机与错误状态", async () => {
      await ready();
      await expect(page.locator(".pdf-page-controls")).toContainText("/ 3");
      await expect(page.locator(".paper-outline")).toContainText("Methodology");
      if (
        await page
          .getByRole("button", { name: "关闭提示", exact: true })
          .isVisible()
      )
        await page
          .getByRole("button", { name: "关闭提示", exact: true })
          .click();
      await page.getByRole("button", { name: "切换深浅主题", exact: true }).click();
      await page.screenshot({
        path: join(project, "test-results/yanshan-paper-reader-dark.png"),
        fullPage: true,
      });
      await page.getByRole("button", { name: "切换深浅主题", exact: true }).click();
      for (const width of [1440, 1024, 768, 375, 320]) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(150);
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth > innerWidth,
          ),
          false,
          width + " 横向溢出",
        );
        if (width <= 1024) {
          const group = page.getByRole("group", {
            name: "阅读工作区面板",
            exact: true,
          });
          for (const name of ["目录与书签", "笔记与资料", "论文原文"]) {
            await group.getByRole("button", { name, exact: true }).click();
            assert.equal(
              await page.evaluate(
                () => document.documentElement.scrollWidth > innerWidth,
              ),
              false,
              width + " " + name,
            );
          }
        }
        if (width === 375)
          await page.screenshot({
            path: join(project, "test-results/yanshan-paper-reader-375.png"),
            fullPage: true,
          });
      }
      await page.setViewportSize({ width: 1600, height: 1000 });
      await nav();
      await page.getByRole("button", { name: "记录论文", exact: true }).click();
      await expect(page.locator(".paper-pdf-empty")).toBeVisible();
      await page
        .getByLabel("文档标题", { exact: true })
        .fill("无法读取的 PDF 验收");
      await page.getByLabel("导入 PDF 原文", { exact: true }).setInputFiles({
        name: "damaged.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.7\nintentionally truncated fixture\n%%EOF"),
      });
      await page
        .getByRole("heading", { name: "暂时无法显示原文", exact: true })
        .waitFor();
      await expect(
        page.getByRole("button", { name: "下载原文件", exact: true }),
      ).toBeVisible();
      assert.deepEqual(failedPdfAssets, []);
      assert.deepEqual(errors, []);
    });
    await scenario("直接导入新文献、多 PDF 切换、锚点与笔记删除", async () => {
      await nav();
      await page.getByRole("button", { name: "记录论文", exact: true }).click();
      await page.getByLabel("导入 PDF 原文", { exact: true }).setInputFiles({
        name: "first-paper.pdf",
        mimeType: "application/pdf",
        buffer: createReaderPdf(),
      });
      await ready();
      await expect(page.getByLabel("文档标题", { exact: true })).toHaveValue(
        "first-paper",
      );
      await expect(page.locator(".paper-save-indicator")).toContainText(
        "已保存",
      );
      await expect(page.locator(".paper-outline")).toContainText("Methodology");
      await page.getByRole("button", { name: "下一页", exact: true }).click();
      await ready();
      await page.locator(".reader-add-note").click();
      await page.getByLabel("笔记标题", { exact: true }).fill("跨附件定位验收");
      await page
        .getByLabel("笔记内容", { exact: true })
        .fill("这条笔记应回到第一份 PDF 的第二页。");
      await page.getByRole("button", { name: "保存笔记", exact: true }).click();
      await expect(
        page.getByRole("dialog", { name: "添加阅读笔记", exact: true }),
      ).toHaveCount(0);
      const doc = (await api("/state")).documents.find(
        (item) => item.title === "first-paper",
      );
      assert.equal(doc.metadata.reader.notes[0].page, 2);
      const firstAsset = doc.metadata.reader.notes[0].assetId;
      const firstName = (await api("/state")).assets.find(
        (asset) => asset.id === firstAsset,
      ).name;
      await page
        .locator(".reader-right")
        .getByRole("tab", { name: "相关资料", exact: true })
        .click();
      await page.locator(".reader-upload-attachment input").setInputFiles({
        name: "second-paper.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from(
          createReaderPdf().toString().replaceAll("Koopman", "DMDTest"),
        ),
      });
      await ready();
      await expect(page.locator(".pdf-page-caption")).toContainText(
        "second-paper.pdf",
      );
      await expect(page.locator(".paper-save-indicator")).toContainText(
        "已保存",
      );
      const changed = await api("/documents/" + doc.id);
      assert.notEqual(changed.metadata.reader.pdfAssetId, firstAsset);
      await page
        .locator(".reader-right")
        .getByRole("tab", { name: "阅读笔记", exact: true })
        .click();
      await page
        .locator(".paper-note-card")
        .getByRole("button", { name: "第 2 页", exact: true })
        .click();
      await ready();
      await expect(page.locator(".pdf-page-caption")).toContainText(firstName);
      await expect(page.getByLabel("PDF 页码", { exact: true })).toHaveValue(
        "2",
      );
      await page
        .getByRole("button", { name: "删除笔记：跨附件定位验收", exact: true })
        .click();
      await expect(page.locator(".paper-note-card")).toHaveCount(0);
      await expect(page.locator(".paper-save-indicator")).toContainText(
        "已保存",
      );
      assert.equal(
        (await api("/documents/" + doc.id)).metadata.reader.notes.length,
        0,
      );
      assert.deepEqual(errors, []);
    });
  },
);
