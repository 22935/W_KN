import { spawn } from "node:child_process";
import { mkdtemp, rm, cp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const project = fileURLToPath(new URL("../", import.meta.url));
const root = await mkdtemp(join(tmpdir(), "wkn-shot-"));
await cp(join(project, "public"), join(root, "public"), { recursive: true });
await cp(join(project, "docs/examples/posts"), join(root, "src/content/posts"), {
  recursive: true,
});
const child = spawn(process.execPath, [join(project, "apps/api/server.mjs")], {
  env: { ...process.env, STUDIO_PORT: "0", WKN_PROJECT_ROOT: root },
  stdio: ["ignore", "pipe", "pipe"],
});
const studio = await new Promise((resolve, reject) => {
  let output = "";
  const timeout = setTimeout(() => reject(new Error("启动超时")), 20000);
  child.stdout.on("data", (d) => {
    output += d;
    const m = output.match(/(http:\/\/127\.0\.0\.1:\d+)\/#token=([a-f0-9]+)/);
    if (m) {
      clearTimeout(timeout);
      resolve({ origin: m[1], token: m[2] });
    }
  });
  child.stderr.on("data", (d) => (output += d));
});
let browser;
try {
  browser = await chromium.launch({ headless: true, channel: "chrome" });
} catch {
  browser = await chromium.launch({ headless: true });
}
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`${studio.origin}/#token=${studio.token}`);
await page.waitForSelector("nav[aria-label='工作台导航']");
await page.getByRole("button", { name: "编辑区" }).click();
await page.waitForTimeout(400);
await page.locator(".write-draft-row").first().click();
await page.waitForSelector(".editor-page");
await page.waitForTimeout(800);
await page.screenshot({ path: join(project, "test-results/editor-before.png") });
await page.setViewportSize({ width: 420, height: 860 });
await page.waitForTimeout(400);
await page.screenshot({ path: join(project, "test-results/editor-before-mobile.png") });
console.log("errors:", errors);
await browser.close();
child.kill();
await new Promise((r) => setTimeout(r, 800));
await rm(root, { recursive: true, force: true }).catch(() => {});
console.log("done");
