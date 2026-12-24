import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { watch } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const apiPort = Number(process.env.STUDIO_PORT ?? 4310);
const vitePort = Number(process.env.STUDIO_VITE_PORT ?? 5173);
if (!Number.isInteger(apiPort) || apiPort <= 0 || apiPort > 65535)
  throw new Error("STUDIO_PORT 必须为 1–65535 的整数");
if (!Number.isInteger(vitePort) || vitePort <= 0 || vitePort > 65535)
  throw new Error("STUDIO_VITE_PORT 必须为 1–65535 的整数");

const token = /^[a-f0-9]{64}$/.test(process.env.YANSHAN_DEV_TOKEN || "")
  ? process.env.YANSHAN_DEV_TOKEN
  : randomBytes(32).toString("hex");
const env = {
  ...process.env,
  YANSHAN_DEV_ORIGIN: `http://127.0.0.1:${vitePort}`,
  YANSHAN_DEV_TOKEN: token,
  STUDIO_API_PORT: String(apiPort),
  STUDIO_VITE_PORT: String(vitePort),
};
const apiUrl = `http://127.0.0.1:${apiPort}`;
const viteUrl = `http://127.0.0.1:${vitePort}`;

let shuttingDown = false;
let apiChild = null;
let viteChild = null;
let restartTimer = null;
const watchers = [];

function startApi() {
  apiChild = spawn(process.execPath, ["apps/api/server.mjs"], {
    cwd: root,
    env,
    stdio: "inherit",
  });
  apiChild.on("exit", () => {
    if (apiChild && !shuttingDown)
      console.log("[dev] API 已退出；修改源码后会自动重启。");
  });
  return apiChild;
}

async function waitFor(url, label, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (shuttingDown) return false;
    try {
      await fetch(url, { signal: AbortSignal.timeout(1000) });
      return true;
    } catch {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  console.error(`[dev] 等待 ${label} 启动超时：${url}`);
  return false;
}

function stopApi() {
  const child = apiChild;
  apiChild = null;
  if (!child || child.exitCode !== null) return Promise.resolve();
  return new Promise((done) => {
    const timer = setTimeout(() => {
      child.kill();
      done();
    }, 3000);
    child.once("exit", () => {
      clearTimeout(timer);
      done();
    });
    child.kill();
  });
}

async function restartApi(file) {
  if (shuttingDown || restartTimer) return;
  restartTimer = setTimeout(async () => {
    restartTimer = null;
    if (shuttingDown) return;
    console.log(`\n[dev] 检测到后端改动 (${file})，重启 API…`);
    await stopApi();
    startApi();
    if (await waitFor(apiUrl, "API", 15000)) {
      await fetch(`${viteUrl}/__yanshan/api-reload`, {
        method: "POST",
      }).catch(() => {});
      console.log("[dev] API 已重启，浏览器已刷新。\n");
    }
  }, 250);
}

function watchDirectory(dir) {
  try {
    watchers.push(
      watch(dir, { recursive: true }, (_event, filename) => {
        if (!filename) return;
        const name = String(filename);
        const ext = extname(name).toLowerCase();
        if (![".mjs", ".js", ".ts", ".json", ".css"].includes(ext)) return;
        if (/(^|[\\/])(node_modules|dist|\.local|\.astro)([\\/]|$)/.test(name))
          return;
        restartApi(name);
      }),
    );
  } catch {
    // 不支持 recursive 的平台退回逐目录监听
    watchers.push(
      watch(dir, (_event, filename) => {
        if (filename) restartApi(String(filename));
      }),
    );
  }
}

function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  if (restartTimer) clearTimeout(restartTimer);
  for (const w of watchers) w.close();
  if (apiChild?.exitCode === null) apiChild.kill();
  if (viteChild?.exitCode === null) viteChild.kill();
  setTimeout(() => process.exit(0), 500).unref();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

startApi();
viteChild = spawn(
  process.execPath,
  [join(root, "node_modules/vite/bin/vite.js"), "--host", "127.0.0.1"],
  { cwd: join(root, "apps/studio"), env, stdio: "inherit" },
);
viteChild.on("exit", (code) => {
  if (!shuttingDown) {
    console.error(`[dev] Vite 已停止 (code ${code})。`);
    shutdown();
  }
});

for (const dir of ["apps/api", "packages"]) watchDirectory(join(root, dir));

const [apiReady, viteReady] = await Promise.all([
  waitFor(apiUrl, "API"),
  waitFor(viteUrl, "Vite"),
]);
if (apiReady && viteReady && !shuttingDown) {
  console.log(
    `\n[dev] 工作台热更新环境已就绪\n` +
      `      前端 HMR：${viteUrl}/（已自动登录，无需复制 token）\n` +
      `      API 服务：${apiUrl}/（后端源码改动自动重启并刷新页面）\n` +
      `      Ctrl+C 停止\n`,
  );
} else {
  shutdown();
  process.exitCode = 1;
}
