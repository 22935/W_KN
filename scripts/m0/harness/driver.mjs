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