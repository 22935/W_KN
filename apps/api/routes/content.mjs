import { renderPreview } from "../preview.mjs";
import {
  documentSchema,
  projectSchema,
  taskSchema,
  templateSchema,
} from "../../../packages/content/index.mjs";
import { failure } from "../http.mjs";

export function mountContent(router, { platform }) {
  router.get("/documents/:id", (req, res) => {
    const doc = platform.get("document", req.params.id);
    if (!doc) throw failure("文档不存在", 404);
    res.json(doc);
  });
  router.post("/documents", (req, res) =>
    res.json(platform.saveDocument(documentSchema.parse(req.body))),
  );
  router.put("/documents/:id", (req, res) => {
    if (!platform.get("document", req.params.id))
      throw failure("文档不存在", 404);
    if (!Number.isInteger(req.body.expectedVersion))
      throw failure("缺少预期版本号");
    res.json(
      platform.saveDocument(req.body, req.params.id, req.body.expectedVersion),
    );
  });
  router.delete("/documents/:id", (req, res) => {
    platform.remove("document", req.params.id);
    res.json({
      deleted: true,
      message: "已移除私有文档；已导出的公开文章需在发布中心另行管理。",
    });
  });
  router.post("/documents/:id/snapshots", (req, res) =>
    res.json(platform.snapshot(req.params.id)),
  );
  router.get("/documents/:id/snapshots", (req, res) =>
    res.json(
      platform.list("revision").filter((r) => r.documentId === req.params.id),
    ),
  );
  router.get("/work-items/:id", (req, res) => {
    const item = platform.get("workItem", req.params.id);
    if (!item) throw failure("任务不存在", 404);
    res.json(item);
  });
  router.post("/work-items", (req, res) =>
    res.json(platform.saveWorkItem(req.body)),
  );
  router.put("/work-items/:id", (req, res) =>
    res.json(
      platform.saveWorkItem(req.body, req.params.id, req.body.expectedVersion),
    ),
  );
  router.delete("/work-items/:id", (req, res) => {
    platform.removeWorkItem(req.params.id, req.body?.expectedVersion);
    res.json({ deleted: true });
  });
  for (const [path, kind, schema] of [
    ["projects", "project", projectSchema],
    ["templates", "template", templateSchema],
    ["tasks", "task", taskSchema],
  ]) {
    router.post(`/${path}`, (req, res) => {
      const input = schema.parse(req.body);
      if (
        kind === "task" &&
        input.documentId &&
        !platform.get("document", input.documentId)
      )
        throw failure("关联文档不存在");
      res.json(platform.save(kind, input));
    });
    router.put(`/${path}/:id`, (req, res) => {
      if (!platform.get(kind, req.params.id)) throw failure("记录不存在", 404);
      if (!Number.isInteger(req.body.expectedVersion))
        throw failure("缺少预期版本号");
      res.json(
        platform.save(
          kind,
          schema.parse(req.body),
          req.params.id,
          req.body.expectedVersion,
        ),
      );
    });
    router.delete(`/${path}/:id`, (req, res) => {
      platform.remove(kind, req.params.id);
      res.json({ deleted: true });
    });
  }
  router.post("/preview", (req, res) => {
    const value = String(req.body.body || "").replace(
      /(?:\.\.\/\.\.\/assets\/imported|\/?images\/imported)\/([a-f0-9]{24}\.[a-z]+)/g,
      (_match, file) => {
        const asset = platform
          .list("asset")
          .find((a) => a.key === file || a.key === `public:${file}`);
        return asset
          ? `/api/v1/assets/${asset.id}/file`
          : `/images/imported/${file}`;
      },
    );
    res.json({ html: renderPreview(value) });
  });
}
