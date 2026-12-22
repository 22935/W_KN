import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm, cp, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const project = fileURLToPath(new URL("../", import.meta.url));

test(
  "工作台可恢复路由：刷新、前进后退、直达链接与筛选恢复",
  { timeout: 120000 },
  async (t) => {
    const root = await mkdtemp(join(tmpdir(), "yanshan-router-"));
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
      await new Promise((resolve) => {
        if (child.exitCode !== null) return resolve();
        child.once("exit", resolve);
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

    await page.goto(url);
    await page.getByRole("heading", { name: /你好，研究者/ }).waitFor();
    const nav = async (name) => {
      if (await page.locator(".mobile-menu").isVisible())
        await page
          .getByRole("button", { name: "打开导航", exact: true })
          .click();
      await page
        .locator(".sidebar")
        .getByRole("button", { name, exact: false })
        .click();
    };

    await t.test("导航写入地址栏，刷新后恢复视图与筛选", async () => {
      await nav("内容库");
      await page.waitForFunction(() => location.hash.includes("#/library"));
      await page.getByRole("button", { name: "网格视图", exact: true }).click();
      await page.waitForFunction(() => location.hash.includes("view=grid"));
      await page.reload();
      await page.getByRole("heading", { name: "内容库" }).waitFor();
      assert.equal(
        await page.getByRole("button", { name: "网格视图", exact: true }).getAttribute("aria-pressed"),
        "true",
        "刷新后网格视图偏好应恢复",
      );
      assert.match(await locationHash(page), /view=grid/);
    });

    await t.test("后退返回上一视图，前进恢复内容库", async () => {
      await nav("阅读区");
      await page.waitForFunction(() => location.hash.includes("#/papers"));
      await page.goBack();
      await page.waitForFunction(() => location.hash.includes("view=grid"));
      await page.getByRole("heading", { name: "内容库" }).waitFor();
      await page.goForward();
      await page.waitForFunction(() => location.hash.includes("#/papers"));
      await page.getByRole("heading", { name: "阅读区" }).waitFor();
    });

    await t.test("文档直达链接在会话内打开编辑器", async () => {
      const docs = await page.evaluate(async () => {
        const headers = {
          Authorization: "Bearer " + sessionStorage.getItem("wkn-session"),
        };
        const state = await (
          await fetch("/api/v1/state", { headers })
        ).json();
        return state.documents
          .filter((doc) => !doc.metadata.sample && doc.kind === "article")
          .map((doc) => ({ id: doc.id, title: doc.title }));
      });
      assert.ok(docs.length, "需要至少一篇真实文章");
      const target = docs[0];
      const base = url.split("#")[0];
      await page.goto(`${base}#/documents/${target.id}?from=library`);
      const titleInput = page.locator("#document-title");
      await titleInput.waitFor();
      assert.equal(
        await titleInput.inputValue(),
        target.title,
        "直达链接应打开对应文档",
      );
    });

    await t.test("未知路径与失效文档显示明确状态", async () => {
      const base = url.split("#")[0];
      await page.goto(`${base}#/does-not-exist`);
      await page.getByRole("heading", { name: "这里没有可打开的内容" }).waitFor();
      await page.goto(`${base}#/documents/missing-id`);
      await page.getByRole("heading", { name: "这里没有可打开的内容" }).waitFor();
    });

    assert.deepEqual(errors, [], "不应出现页面脚本错误");
  },
);

function locationHash(page) {
  return page.evaluate(() => location.hash);
}
