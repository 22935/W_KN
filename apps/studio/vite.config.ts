import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { localPdfAssets } from "./pdf-assets";

const studioRoot = dirname(fileURLToPath(import.meta.url));
const apiPort = Number(
  process.env.STUDIO_API_PORT ?? process.env.STUDIO_PORT ?? 4310,
);
const vitePort = Number(process.env.STUDIO_VITE_PORT ?? 5173);
const devToken = process.env.YANSHAN_DEV_TOKEN || "";

/** 热更新开发模式下自动带上本机工作台会话，免去手动复制 #token=…。 */
function devSessionToken(token: string): Plugin {
  return {
    name: "yanshan-dev-session",
    apply: "serve",
    transformIndexHtml(html) {
      if (!/^[a-f0-9]{64}$/.test(token)) return html;
      return html.replace(
        "<head>",
        `<head><script>if(!sessionStorage.getItem("wkn-session")){location.hash="token=${token}";}</script>`,
      );
    },
  };
}

/** API 自动重启后通知浏览器刷新，让后端改动也即时生效。 */
function apiReloadBridge(): Plugin {
  return {
    name: "yanshan-api-reload",
    apply: "serve",
    configureServer(server) {
      return () => {
        server.middlewares.use("/__yanshan/api-reload", (req, res) => {
          if (
            req.method !== "POST" ||
            !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
              req.socket.remoteAddress || "",
            )
          ) {
            res.statusCode = 403;
            res.end("forbidden");
            return;
          }
          server.ws.send({ type: "full-reload" });
          res.statusCode = 204;
          res.end();
        });
      };
    },
  };
}

export default defineConfig({
  cacheDir: resolve(studioRoot, "node_modules/.vite-dev"),
  plugins: [
    react(),
    localPdfAssets(),
    devSessionToken(devToken),
    apiReloadBridge(),
  ],
  server: {
    host: "127.0.0.1",
    port: vitePort,
    strictPort: true,
    fs: {
      deny: [
        "**/.local/**",
        "**/.references/**",
        "**/.env",
        "**/.env.*",
        "**/.git/**",
        "**/*.{crt,pem}",
      ],
    },
    proxy: {
      "/api": {
        target: `http://127.0.0.1:${apiPort}`,
        changeOrigin: true,
      },
    },
  },
  // 沙箱禁止批量删除旧产物时可设置 WKN_PRESERVE_DIST=1 跳过清空 dist。
  build: {
    chunkSizeWarningLimit: 800,
    emptyOutDir: process.env.WKN_PRESERVE_DIST !== "1",
  },
});
