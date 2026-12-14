import { gitStatus } from "../../../packages/publishers/index.mjs";
import { wrap } from "../http.mjs";

const defaultSite = {
  name: "砚山",
  englishName: "YANSHAN",
  description: "让文字有形，让思考成山。写作、阅读与研究，在此相逢。",
};

// Capabilities are the single place where undelivered features stay visibly off.
export const capabilities = {
  storage: "sqlite",
  pdf: "pdfjs-reader",
  mode: "local",
  ai: "manual",
  latex: false,
  drawio: "source-files",
  server: false,
};

export function mountState(router, { platform, root }) {
  router.get(
    "/state",
    wrap(async (_req, res) =>
      res.json({
        schemaVersion: 1,
        documents: platform.list("document"),
        projects: platform.list("project"),
        assets: platform.list("asset").map(({ key, ...asset }) => asset),
        templates: platform.list("template"),
        tasks: platform.list("task"),
        workItems: platform.list("workItem"),
        site: platform.setting("site", defaultSite),
        capabilities,
        git: await gitStatus(root),
      }),
    ),
  );
}
