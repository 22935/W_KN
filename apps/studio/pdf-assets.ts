import type { Plugin } from "vite";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { readFile, readdir } from "node:fs/promises";

const require = createRequire(import.meta.url);
const root = dirname(require.resolve("pdfjs-dist/package.json"));
const directories = ["cmaps", "standard_fonts", "wasm"];

export function localPdfAssets(): Plugin {
  return {
    name: "yanshan-local-pdf-assets",
    async generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "pdfjs/LICENSE",
        source: await readFile(join(root, "LICENSE")),
      });
      for (const directory of directories) {
        const entries = await readdir(join(root, directory), {
          withFileTypes: true,
        });
        for (const entry of entries)
          if (entry.isFile())
            this.emitFile({
              type: "asset",
              fileName: "pdfjs/" + directory + "/" + entry.name,
              source: await readFile(join(root, directory, entry.name)),
            });
      }
    },
    configureServer(server) {
      server.middlewares.use("/pdfjs", async (request, response, next) => {
        const path = (request.url || "").split("?")[0];
        if (!/^\/(cmaps|standard_fonts|wasm)\/[\w.-]+$/.test(path))
          return next();
        try {
          const bytes = await readFile(join(root, ...path.slice(1).split("/")));
          response.setHeader(
            "Content-Type",
            path.endsWith(".wasm")
              ? "application/wasm"
              : "application/octet-stream",
          );
          response.end(bytes);
        } catch {
          next();
        }
      });
    },
  };
}
