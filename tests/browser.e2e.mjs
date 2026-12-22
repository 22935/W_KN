import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm, cp, mkdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { chromium } from "playwright";
import { readdir } from "node:fs/promises";
import matter from "gray-matter";

const project = fileURLToPath(new URL("../", import.meta.url));
const builtHome = await readFile(join(project, "dist/index.html"), "utf8");
const base =
  process.env.E2E_BASE_PATH ||
  new URL(builtHome.match(/<link rel="canonical" href="([^"]+)/)[1]).pathname;
const publicPosts = await Promise.all(
  (await readdir(join(project, "src/content/posts")))
    .filter((file) => file.endsWith(".md"))
    .map(async (file) => {
      const { data } = matter(
        await readFile(join(project, "src/content/posts", file), "utf8"),
      );
      return { id: file.slice(0, -3), ...data };
    }),
);
const primaryCategory = publicPosts[0].category;
const primaryPost =
  publicPosts.find((post) => post.title.includes("PyTorch")) || publicPosts[0];
const searchWord = primaryPost.title.includes("PyTorch")
  ? "PyTorch"
  : primaryPost.title.slice(0, 4);

test(
  "浏览器端到端验收：博客与本地工作台单一界面",
  { timeout: 180000 },
  async (t) => {
    const root = await mkdtemp(join(tmpdir(), "wkn-browser-"));
    await cp(join(project, "public"), join(root, "public"), {
      recursive: true,
    });
    await cp(
      join(project, "docs/examples/posts"),
      join(root, "src/content/posts"),
      { recursive: true },
    );
    const child = spawn(
      process.execPath,
      [join(project, "apps/api/server.mjs")],
      {
        env: { ...process.env, STUDIO_PORT: "0", WKN_PROJECT_ROOT: root },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    const app = express();
    app.use(base, express.static(join(project, "dist")));
    const web = await new Promise((resolve) => {
      const server = app.listen(0, "127.0.0.1", () => resolve(server));
    });
    const blog = `http://127.0.0.1:${web.address().port}${base}`;
    let browser;
    let context;
    t.after(async () => {
      await context?.close();
      await browser?.close();
      web.close();
      child.kill();
      await new Promise((resolve) => {
        if (child.exitCode !== null) return resolve();
        child.once("exit", resolve);
        setTimeout(resolve, 3000).unref();
      });
      assert.ok(resolve(root).startsWith(resolve(tmpdir()) + sep));
      assert.ok(root.includes("wkn-browser-"));
      await rm(root, { recursive: true, force: true });
    });
    const studio = await new Promise((resolve, reject) => {
      let output = "";
      const timeout = setTimeout(
        () => reject(new Error("Studio 启动超时")),
        20000,
      );
      child.stdout.on("data", (data) => {
        output += data;
        const match = output.match(
          /(http:\/\/127\.0\.0\.1:\d+)\/#token=([a-f0-9]+)/,
        );
        if (match) {
          clearTimeout(timeout);
          resolve({ origin: match[1], token: match[2] });
        }
      });
      child.once("exit", (code) => {
        clearTimeout(timeout);
        reject(new Error(`Studio 启动失败：${code}`));
      });
      child.stderr.on("data", (data) => (output += data));
    });
    try {
      browser = await chromium.launch({ headless: true, channel: "chrome" });
    } catch {
      browser = await chromium.launch({ headless: true });
    }
    context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await mkdir(join(project, "test-results"), { recursive: true });
    await t.test("首页、分类和主题持久化", async () => {
      await page.goto(blog);
      assert.match(await page.title(), /砚山/);
      await page
        .locator("[data-category]")
        .filter({ hasText: primaryCategory })
        .click();
      assert.equal(
        await page.locator("[data-post-category]:visible").count(),
        Math.min(
          6,
          publicPosts.filter((post) => post.category === primaryCategory)
            .length,
        ),
      );
      await page.locator('[data-category="all"]').click();
      await page.locator(".theme-toggle").click();
      const theme = await page.locator("html").getAttribute("data-theme");
      await page.reload();
      assert.equal(
        await page.locator("html").getAttribute("data-theme"),
        theme,
      );
      await page.evaluate(() => {
        document.documentElement.dataset.theme = "light";
        localStorage.setItem("wkn-theme", "light");
      });
      await page.screenshot({
        path: join(project, "test-results/blog-desktop.png"),
        fullPage: true,
      });
    });
    await t.test("静态全文搜索、Esc 关闭和文章跳转", async () => {
      await page.locator("#search-open").click();
      await page.locator("#search-input").fill(searchWord);
      await page.locator(".search-result").first().waitFor();
      assert.ok((await page.locator(".search-result").count()) >= 1);
      const href = await page
        .locator(".search-result")
        .first()
        .getAttribute("href");
      assert.ok(href.includes(base));
      await page.keyboard.press("Escape");
      assert.equal(
        await page.locator("#search-dialog").evaluate((d) => d.open),
        false,
      );
      await page.goto(new URL(href, blog).href);
      assert.equal(await page.locator("article h1").count(), 1);
      assert.ok((await page.locator(".toc a").count()) > 1);
      const anchor = await page.locator(".toc a").first().getAttribute("href");
      assert.ok(
        await page.evaluate(
          (hash) =>
            !!document.getElementById(decodeURIComponent(hash.slice(1))),
          anchor,
        ),
      );
      assert.ok((await page.locator("pre code").count()) > 0);
      assert.ok(
        (await page.locator("pre code span[style]").count()) > 0,
        "代码高亮应保留样式",
      );
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.locator(".copy-code").first().click();
      await page.waitForFunction(
        () => document.querySelector(".copy-code")?.textContent === "已复制",
      );
      assert.equal(
        (await page.evaluate(() => navigator.clipboard.readText()))
          .replaceAll("\r\n", "\n")
          .trim(),
        (await page.locator(".prose pre code").first().textContent()).trim(),
      );
    });
    await t.test("手机宽度、减少动效与页面导航", async () => {
      await page.setViewportSize({ width: 375, height: 812 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      for (const path of [
        "",
        "journal/",
        "archive/",
        "about/",
        `posts/${primaryPost.id}/`,
        "studio/",
      ]) {
        await page.goto(blog + path);
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth > innerWidth,
          ),
          false,
          `${path} 不应出现横向溢出`,
        );
      }
      await page.goto(
        blog + "journal/?category=" + encodeURIComponent(primaryCategory),
      );
      assert.equal(
        await page.locator(".filter-post:visible").count(),
        Math.min(
          9,
          publicPosts.filter((post) => post.category === primaryCategory)
            .length,
        ),
      );
      await page.goto(blog);
      await page.screenshot({
        path: join(project, "test-results/blog-mobile.png"),
        fullPage: true,
      });
      await page.setViewportSize({ width: 1440, height: 1000 });
    });
    await t.test("工作台单一界面加载，旧路由已移除", async () => {
      await page.goto(`${studio.origin}/#token=${studio.token}`);
      await page.waitForFunction(
        () => !!document.querySelector("#workspace-main"),
      );
      const navText = await page.locator("nav").innerText();
      for (const label of ["首页", "内容库", "编辑区", "阅读区", "日程表", "设置"]) {
        assert.ok(navText.includes(label), `导航应包含 ${label}`);
      }
      const removed = await page.evaluate(async () => {
        const token = sessionStorage.getItem("wkn-session");
        const [old, legacy] = await Promise.all([
          fetch("/api/state", {
            headers: { Authorization: "Bearer " + token },
          }),
          fetch("/legacy/"),
        ]);
        return [old.status, legacy.status];
      });
      assert.deepEqual(removed, [404, 404]);
      await page.screenshot({
        path: join(project, "test-results/studio-desktop.png"),
        fullPage: true,
      });
    });
    await t.test("发布中心：内容迁移导入与重复来源保留已有草稿", async () => {
      await page.locator("nav button", { hasText: "设置" }).click();
      await page
        .locator('input[placeholder*="CSDN 来源链接"]')
        .fill("https://blog.csdn.net/test/article/details/123456");
      const html =
        '<h1 id="articleContentId">浏览器迁移验收</h1><div class="article-info-box"><span class="time">2024-06-01 12:00</span></div><div id="content_views"><h2>迁移标题</h2><p>这是一段足够长的 CSDN 测试正文，用来验证导入页面。</p></div>';
      const picker = page.locator(".file-picker input[type=file]");
      await picker.setInputFiles({
        name: "saved.html",
        mimeType: "text/html",
        buffer: Buffer.from(html),
      });
      await page.waitForFunction(
        () => document.querySelectorAll(".report-item").length === 1,
      );
      assert.match(
        await page.locator(".report-list").last().innerText(),
        /已导入本地草稿/,
      );
      await picker.setInputFiles({
        name: "saved.html",
        mimeType: "text/html",
        buffer: Buffer.from(html),
      });
      await page.waitForFunction(
        () => document.querySelectorAll(".report-item").length === 2,
      );
      assert.match(
        await page.locator(".report-item").first().innerText(),
        /该来源已导入/,
      );
    });
    await t.test("发布中心：平台账号、批量分发与版本去重", async () => {
      for (const name of ["验收账号甲", "验收账号乙"]) {
        await page.locator("button", { hasText: "添加账号" }).first().click();
        await page.locator(".modal input").fill(name);
        await page.locator(".modal button", { hasText: "添加账号" }).click();
        await page.waitForFunction(
          (name) =>
            [...document.querySelectorAll(".account-card h3")].some(
              (el) => el.textContent === name,
            ),
          name,
        );
      }
      assert.equal(await page.locator(".account-card").count(), 2);
      await page
        .locator(".publish-field select")
        .first()
        .selectOption({ label: "浏览器迁移验收" });
      for (const input of await page.locator(".target-list input").all())
        await input.check();
      await page.locator("button", { hasText: "准备分发" }).click();
      await page.waitForFunction(
        () => document.querySelectorAll(".job-card").length === 2,
      );
      await page.waitForFunction(
        () =>
          [...document.querySelectorAll(".job-card .delivery-badge")].every(
            (el) => el.textContent === "交付文件已准备",
          ),
        { timeout: 20000 },
      );
      await page.locator("button", { hasText: "准备分发" }).click();
      await page.waitForTimeout(500);
      assert.equal(await page.locator(".job-card").count(), 2);
    });
    await t.test("第三方 SDK 交付在独立端口且不会自动标记发布", async () => {
      const response = await page.evaluate(async () => {
        const token = sessionStorage.getItem("wkn-session");
        const jobs = await (
          await fetch("/api/v1/deliveries", {
            headers: { Authorization: "Bearer " + token },
          })
        ).json();
        return await (
          await fetch(`/api/v1/deliveries/${jobs[0].id}/handoff`, {
            method: "POST",
            headers: {
              Authorization: "Bearer " + token,
              "Content-Type": "application/json",
            },
            body: "{}",
          })
        ).json();
      });
      const handoff = await context.newPage();
      await handoff.route(
        "**/wechatsync/article-syncjs@latest/dist/main.js",
        (route) =>
          route.fulfill({
            contentType: "application/javascript",
            body: "window.syncPost=(article)=>{window.testArticle=article}",
          }),
      );
      await handoff.route(
        "**/wechatsync/article-syncjs@latest/dist/styles.css",
        (route) => route.fulfill({ contentType: "text/css", body: "" }),
      );
      await handoff.goto(response.url);
      assert.notEqual(new URL(response.url).port, new URL(studio.origin).port);
      assert.ok(!(await handoff.content()).includes(studio.token));
      await handoff.locator("#sync").click();
      await handoff.waitForFunction(
        () => window.testArticle?.title === "浏览器迁移验收",
      );
      assert.match(await handoff.locator("#preview").innerText(), /迁移标题/);
      await handoff.close();
      const statuses = await page
        .locator(".job-card .delivery-badge")
        .allInnerTexts();
      assert.ok(
        statuses.every((text) => text !== "作者确认已发布"),
        "准备完成不等于已发布",
      );
    });
    await t.test("工作台手机布局与页面脚本无异常", async () => {
      // The sidebar becomes a drawer on narrow screens, so overflow is checked per view.
      await page.setViewportSize({ width: 375, height: 812 });
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
        "发布中心不应横向溢出",
      );
      await page.setViewportSize({ width: 1440, height: 1000 });
      for (const label of [
        "首页",
        "内容库",
        "编辑区",
        "阅读区",
        "日程表",
        "设置",
      ]) {
        await page.locator("nav button", { hasText: label }).click();
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth > innerWidth,
          ),
          false,
          label + " 不应横向溢出",
        );
      }
      assert.deepEqual(errors, []);
    });
  },
);
