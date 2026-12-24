import express from "express";
import { mountPlatform } from "./platform.mjs";
import { restoreBackup } from "../../packages/storage/backup.mjs";
import { openPlatform } from "../../packages/storage/index.mjs";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";

const root = process.env.WKN_PROJECT_ROOT
  ? resolve(process.env.WKN_PROJECT_ROOT)
  : join(dirname(fileURLToPath(import.meta.url)), "../..");
if (process.env.YANSHAN_RESTORE)
  await restoreBackup(
    join(root, ".local"),
    resolve(process.env.YANSHAN_RESTORE),
  );
const platform = await openPlatform(join(root, ".local"));
const app = express();
const devOrigin = process.env.YANSHAN_DEV_ORIGIN || "";
if (devOrigin && !/^http:\/\/127\.0\.0\.1:\d+$/.test(devOrigin))
  throw new Error("开发来源仅接受明确的本机回环地址");
// 热更新开发环境由启动器注入固定会话 token，避免 API 重启后前端掉线。
// 仅在本机开发来源开启时生效，正式使用始终生成随机 token。
const devToken = devOrigin ? process.env.YANSHAN_DEV_TOKEN || "" : "";
if (devToken && !/^[a-f0-9]{64}$/.test(devToken))
  throw new Error("YANSHAN_DEV_TOKEN 必须为 64 位十六进制字符串");
const token = devToken || randomBytes(32).toString("hex");
let port = Number(process.env.STUDIO_PORT ?? 4310);
let host = `127.0.0.1:${port}`;
let origin = `http://${host}`;
if (!Number.isInteger(port) || port < 0 || port > 65535)
  throw new Error("STUDIO_PORT 必须为 0–65535 的整数");
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
    "Cache-Control": "no-store",
  });
  if (req.headers.host !== host)
    return res.status(403).json({ error: "请求来源主机不正确" });
  if (
    req.headers.origin &&
    req.headers.origin !== origin &&
    req.headers.origin !== devOrigin
  )
    return res.status(403).json({ error: "不允许跨站请求本地工作台" });
  next();
});
app.use("/api", (req, res, next) => {
  const cookie = String(req.headers.cookie || "")
    .split(";")
    .map((x) => x.trim())
    .find((x) => x.startsWith("yanshan_session="))
    ?.slice(16);
  const given = String(
    req.headers.authorization ||
      (req.method === "GET" && req.path.startsWith("/v1/assets/") && cookie
        ? "Bearer " + cookie
        : ""),
  ).replace(/^Bearer /, "");
  const a = Buffer.from(given),
    b = Buffer.from(token);
  if (a.length !== b.length || !timingSafeEqual(a, b))
    return res
      .status(401)
      .json({ error: "会话已失效，请使用启动终端中的完整链接重新进入" });
  if (
    !["GET", "HEAD", "DELETE"].includes(req.method) &&
    !req.is("application/json")
  )
    return res.status(415).json({ error: "请求须使用 JSON 格式" });
  next();
});
app.use(express.json({ limit: "75mb" }));
app.post("/api/v1/session", (_req, res) => {
  res.setHeader(
    "Set-Cookie",
    `yanshan_session=${token}; HttpOnly; SameSite=Strict; Path=/`,
  );
  res.json({ authenticated: true });
});
const lifecycle = await mountPlatform(app, { platform, root });
app.use(
  express.static(
    join(dirname(fileURLToPath(import.meta.url)), "../studio/dist"),
    { index: "index.html" },
  ),
);
app.get("/", (_req, res) =>
  res
    .status(503)
    .type("text")
    .send("请先运行 npm run build:studio，再启动 npm run studio。"),
);
app.get("/favicon.svg", (_req, res) =>
  res.sendFile(join(root, "public/favicon.svg")),
);
// Imported images stay readable by Markdown previews without exposing the session.
app.use("/images/imported", (req, res, next) => {
  const given = String(req.headers.cookie || "")
    .split(";")
    .map((x) => x.trim())
    .find((x) => x.startsWith("yanshan_session="))
    ?.slice(16);
  if (given !== token) return res.status(401).end();
  next();
});
app.use(
  "/images/imported",
  express.static(join(root, ".local/assets"), {
    index: false,
    dotfiles: "deny",
  }),
);
app.use(
  "/images/imported",
  express.static(join(root, "src/assets/imported"), {
    index: false,
    dotfiles: "deny",
  }),
);
app.use(
  "/images",
  express.static(join(root, "public/images"), {
    index: false,
    dotfiles: "deny",
  }),
);
app.use("/api", (_req, res) =>
  res.status(404).json({ error: "API 地址不存在" }),
);
app.use((err, _req, res, _next) =>
  res.status(err.type === "entity.too.large" ? 413 : err.status || 400).json({
    error:
      err.type === "entity.too.large"
        ? "请求数据超过 75 MB 限制；图片和文本文件最多 5 MB，PDF 最多 50 MB"
        : err.issues?.map((i) => i.message).join("；") ||
          err.message ||
          "操作失败",
  }),
);

const server = app.listen(port, "127.0.0.1", () => {
  port = server.address().port;
  host = `127.0.0.1:${port}`;
  origin = `http://${host}`;
  console.log(
    `\n砚山 Yanshan · 创作与研究\n\n${origin}/#token=${token}\n\n草稿与账号会话保存在 .local/，请勿提交此目录。\nCtrl+C 停止工作台。\n`,
  );
});
server.on("error", (error) => {
  console.error(
    error.code === "EADDRINUSE"
      ? `端口 ${port} 已被占用，可设置 STUDIO_PORT 使用其他端口。`
      : error.message,
  );
  process.exitCode = 1;
});
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, async () => {
    await lifecycle.close();
    server.close(() => {
      platform.close();
      process.exit(0);
    });
  });
