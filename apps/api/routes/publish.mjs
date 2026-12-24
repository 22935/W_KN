import { htmlToMarkdown, toLegacy } from "../../../packages/content/index.mjs";
import {
  deletePublicPost,
  gitStatus,
  pushBlog,
  writePublicPost,
} from "../../../packages/publishers/index.mjs";
import { failure, wrap } from "../http.mjs";

// Writing into the public directory is a separate, explicit step; pushing is another.
export function mountPublish(router, { platform, root }) {
  router.post(
    "/documents/:id/publish",
    wrap(async (req, res) => {
      const doc = platform.get("document", req.params.id);
      if (!doc) throw failure("文档不存在", 404);
      if (doc.kind !== "article" && doc.kind !== "note")
        throw failure("首阶段仅发布文章与笔记，图解和论文请先导出为文章");
      if (req.body.expectedVersion !== doc.version)
        throw failure("发布版本已变化，请重新核对", 409);
      // 随笔的正文是富文本 HTML：公开前转成站点可渲染的 Markdown，排版样式留在本地。
      let body = doc.format === "html" ? htmlToMarkdown(doc.body) : doc.body;
      if (!body.trim()) throw failure("正文不能为空", 400);
      for (const asset of platform.list("asset")) {
        const path = `/api/v1/assets/${asset.id}/file`;
        if (!body.includes(path)) continue;
        if (!asset.mime.startsWith("image/"))
          throw failure("正文包含私有非图片资源，请移除链接或先公开导出");
        body = body.replaceAll(
          path,
          `/images/imported/${asset.key.replace("public:", "")}`,
        );
      }
      if (body.includes("/api/"))
        throw failure("正文仍包含私有接口链接，请先核对");
      const result = await writePublicPost(
        root,
        { ...toLegacy(doc), body },
        doc.metadata.publicId,
      );
      platform.snapshot(doc.id);
      const saved = platform.saveDocument(
        { ...doc, metadata: { ...doc.metadata, publicId: result.id } },
        doc.id,
        doc.version,
      );
      platform.save(
        "document",
        { ...saved, publishedVersion: doc.version },
        doc.id,
        saved.version,
      );
      res.json({
        ...result,
        message: "已写入公开目录，尚需提交推送并等待站点构建。",
      });
    }),
  );
  router.delete("/publish/posts/:id", async (req, res, next) => {
    try {
      await deletePublicPost(root, req.params.id);
      res.json({
        deleted: true,
        message: "已移除本地公开文章文件，推送后更新网站。",
      });
    } catch (error) {
      next(error);
    }
  });
  router.post(
    "/publish/sync",
    wrap(async (_req, res) => res.json(await pushBlog(root))),
  );
  router.get(
    "/publish/status",
    wrap(async (_req, res) => res.json(await gitStatus(root))),
  );
}
