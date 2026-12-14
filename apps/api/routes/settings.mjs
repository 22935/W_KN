import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { siteSchema } from "../../../packages/content/index.mjs";
import { exportBackup } from "../../../packages/storage/backup.mjs";
import { wrap } from "../http.mjs";

const defaultSite = {
  name: "砚山",
  englishName: "YANSHAN",
  description: "让文字有形，让思考成山。写作、阅读与研究，在此相逢。",
};

export function mountSettings(router, { platform, root }) {
  router.put("/settings/site", (req, res) => {
    const site = siteSchema.parse(req.body);
    platform.set("site", site);
    res.json(site);
  });
  router.post(
    "/settings/site/export",
    wrap(async (_req, res) => {
      await writeFile(
        join(root, "src/site.json"),
        JSON.stringify(platform.setting("site", defaultSite), null, 2) + "\n",
      );
      res.json({ message: "品牌配置已写入公开站源文件，提交推送后生效。" });
    }),
  );
  router.get(
    "/backup",
    wrap(async (_req, res) =>
      res
        .attachment(`yanshan-${new Date().toISOString().slice(0, 10)}.zip`)
        .send(await exportBackup(platform)),
    ),
  );
}
