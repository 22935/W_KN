import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { saveUploadedImage } from "../../../packages/storage/assets.mjs";
import { failure, wrap } from "../http.mjs";
import { mimeTypes, privateAssets } from "../registry.mjs";

const limits = { pdf: 50_000_000, other: 5_000_000 };

export function mountAssets(router, { platform, root }) {
  router.post(
    "/assets",
    wrap(async (req, res) => {
      const name = String(req.body.name || "")
        .replace(/[\\/\u0000-\u001f]/g, "_")
        .slice(0, 200);
      const ext = extname(name).toLowerCase();
      const mime = mimeTypes[ext];
      if (!mime || !name)
        throw failure(
          "支持 PNG / JPEG / GIF / WebP / PDF / Markdown / draw.io 文件",
        );
      const base64 = String(req.body.base64 || "");
      if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) throw failure("文件编码无效");
      const bytes = Buffer.from(base64, "base64");
      if (bytes.length > (ext === ".pdf" ? limits.pdf : limits.other))
        throw failure("文件超过大小限制", 413);
      const sha256 = createHash("sha256").update(bytes).digest("hex");
      // Identical bytes never get a second identity; the existing record is returned.
      const duplicate = platform.list("asset").find((a) => a.sha256 === sha256);
      if (duplicate) return res.json({ ...duplicate, key: undefined });
      let key = `${sha256.slice(0, 24)}${ext}`;
      if (mime.startsWith("image/")) {
        key = (await saveUploadedImage(privateAssets(root), base64)).filename;
      } else {
        if (ext === ".pdf" && bytes.subarray(0, 5).toString() !== "%PDF-")
          throw failure("不是有效 PDF 文件");
        if (
          ext === ".drawio" &&
          !/<mxfile[\s>]|<mxGraphModel[\s>]/.test(bytes.toString("utf8"))
        )
          throw failure("不是 draw.io 源文件");
        if (ext !== ".pdf" && bytes.includes(0))
          throw failure("文本文件内容无效");
        await mkdir(privateAssets(root), { recursive: true });
        await writeFile(join(privateAssets(root), key), bytes);
      }
      const { key: _key, ...asset } = platform.save("asset", {
        name,
        key,
        mime,
        size: bytes.length,
        sha256,
        origin: "本机导入",
      });
      res.json(asset);
    }),
  );
  router.get(
    "/assets/:id/file",
    wrap(async (req, res) => {
      const asset = platform.get("asset", req.params.id);
      if (!asset) throw failure("资源不存在", 404);
      const path = asset.key.startsWith("public:")
        ? join(root, "src/assets/imported", asset.key.slice(7))
        : join(privateAssets(root), asset.key);
      const bytes = await readFile(path);
      res.setHeader("X-Frame-Options", "SAMEORIGIN");
      res.type(asset.mime);
      if (req.query.download === "1" || asset.mime === "text/plain")
        res.attachment(asset.name);
      res.send(bytes);
    }),
  );
  router.delete("/assets/:id", (req, res) => {
    platform.remove("asset", req.params.id);
    res.json({ deleted: true });
  });
}
