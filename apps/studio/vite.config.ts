import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { localPdfAssets } from "./pdf-assets";
export default defineConfig({
  plugins: [react(), localPdfAssets()],
  server: {
    port: 5173,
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
    proxy: { "/api": { target: "http://127.0.0.1:4310", changeOrigin: true } },
  },
  build: { chunkSizeWarningLimit: 800 },
});
