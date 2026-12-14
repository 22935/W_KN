import { readFile, access } from "node:fs/promises";
import { join } from "node:path";
import {
  platforms,
  openLogin,
  closeAccount,
  closeBrowsers,
  makeDelivery,
  prefillEditor,
  validateRemoteLink,
} from "../../../packages/delivery/index.mjs";
import { createHandoffServer } from "../../../packages/delivery/handoff.mjs";
import { toLegacy } from "../../../packages/content/index.mjs";
import { validatePost, versionHash } from "../../../packages/content/markdown.mjs";
import { failure, wrap } from "../http.mjs";

const deliveryFiles = [
  "article.md",
  "article.html",
  "manifest.json",
  "article.zip",
];
const contentType = (name) =>
  name.endsWith(".zip")
    ? "application/zip"
    : name.endsWith(".html")
      ? "text/plain"
      : name.endsWith(".json")
        ? "application/json"
        : "text/markdown";

export function mountDelivery(router, { platform, root }) {
  // Durable queue: interrupted tasks are never silently called successful or retried.
  platform.transaction(() => {
    for (const job of platform.list("deliveryJob")) {
      if (!["queued", "running"].includes(job.status)) continue;
      platform.save(
        "deliveryJob",
        {
          ...job,
          status: "needs-verification",
          message: "上次运行被中断，请核对平台编辑器和交付文件后再继续。",
        },
        job.id,
        job.version,
      );
    }
  });
  let handoff;
  let queue = Promise.resolve();
  const advance = (job) => {
    queue = queue
      .then(async () => {
        try {
          const current = platform.get("deliveryJob", job.id);
          platform.saveDelivery(
            { ...current, status: "running", message: "正在准备内容" },
            job.id,
            current.version,
          );
          const { warnings } = await makeDelivery(root, job, job.post);
          let result = {
            status: "prepared",
            message: "交付文件已生成，尚未向远端提交。",
          };
          if (job.mode === "browser") {
            const account = platform.get("account", job.accountId);
            if (!account) throw new Error("账号已删除");
            result = await prefillEditor(root, account, job.post);
          }
          const latest = platform.get("deliveryJob", job.id);
          platform.saveDelivery(
            { ...latest, ...result, warnings },
            job.id,
            latest.version,
          );
        } catch (error) {
          const latest = platform.get("deliveryJob", job.id);
          platform.saveDelivery(
            {
              ...latest,
              status: "failed",
              message: String(error.message).slice(0, 1000),
            },
            job.id,
            latest.version,
          );
        }
      })
      .catch((error) => console.error("分发队列错误：", error.message));
  };
  router.get("/delivery/platforms", (_req, res) =>
    res.json(
      Object.entries(platforms).map(([id, entry]) => ({
        id,
        name: entry.name,
      })),
    ),
  );
  router.get("/accounts", (_req, res) => res.json(platform.list("account")));
  router.post("/accounts", (req, res) => {
    res.json(platform.saveAccount(req.body));
  });
  router.post(
    "/accounts/:id/login",
    wrap(async (req, res) => {
      const account = platform.get("account", req.params.id);
      if (!account) throw failure("账号不存在", 404);
      res.json(await openLogin(root, account));
    }),
  );
  router.delete("/accounts/:id", async (req, res, next) => {
    try {
      await closeAccount(req.params.id);
      platform.remove("account", req.params.id);
      res.json({
        deleted: true,
        message:
          "账号已移出工作台，浏览器会话目录保留在本机 .local/profiles，可自行删除。",
      });
    } catch (error) {
      next(error);
    }
  });
  router.get("/deliveries", (_req, res) =>
    res.json(platform.list("deliveryJob")),
  );
  router.post(
    "/deliveries",
    wrap(async (req, res) => {
      const targets = [...new Set(req.body.accounts || [])];
      if (!targets.length) throw failure("请至少选择一个目标账号");
      const document = platform.get("document", req.body.documentId);
      if (!document) throw failure("文档不存在", 404);
      const post = validatePost(toLegacy(document, platform.list("asset")));
      const mode = req.body.mode === "browser" ? "browser" : "package";
      const hash = versionHash(post);
      const jobs = [];
      for (const id of targets) {
        const account = platform.get("account", id);
        if (!account) throw failure("所选账号不存在");
        const duplicate = platform
          .list("deliveryJob")
          .find(
            (job) =>
              job.accountId === id &&
              job.hash === hash &&
              job.status !== "failed",
          );
        if (duplicate) {
          jobs.push({ ...duplicate, reused: true });
          continue;
        }
        const job = platform.saveDelivery({
          accountId: id,
          accountName: account.name,
          platform: account.platform,
          title: post.title,
          hash,
          status: "queued",
          mode,
          documentId: document.id,
          post,
          message: "等待准备分发内容",
        });
        jobs.push(job);
      }
      for (const job of jobs.filter((entry) => !entry.reused)) advance(job);
      res.json({
        jobs: jobs.map(({ post: _post, ...job }) => job),
        message: "任务已创建；请查看每个账号的实际状态。",
      });
    }),
  );
  router.post("/deliveries/:id/retry", (req, res) => {
    const job = platform.get("deliveryJob", req.params.id);
    if (!job) throw failure("任务不存在", 404);
    if (["queued", "running", "confirmed-by-author"].includes(job.status))
      throw failure("当前状态不能重试");
    if (req.body.confirmed !== true)
      throw failure("请先核对远端，确认不会重复发布");
    platform.saveDelivery(
      {
        ...job,
        status: "failed",
        message: "作者已检查远端，允许重新准备",
      },
      job.id,
      job.version,
    );
    res.json({
      post: job.post,
      accountId: job.accountId,
      mode: job.mode,
      message: "可重新创建分发任务",
    });
  });
  router.post("/deliveries/:id/confirm", (req, res) => {
    const job = platform.get("deliveryJob", req.params.id);
    if (!job) throw failure("任务不存在", 404);
    if (["queued", "running"].includes(job.status))
      throw failure("请等待任务执行结束");
    const remoteUrl = validateRemoteLink(
      job.platform,
      String(req.body.url || ""),
    );
    const saved = platform.saveDelivery(
      {
        ...job,
        status: "confirmed-by-author",
        remoteUrl,
        message: "作者已填写并确认远端文章地址；系统未独立验证远端可见性。",
        confirmedAt: new Date().toISOString(),
      },
      job.id,
      job.version,
    );
    res.json(saved);
  });
  router.get(
    "/deliveries/:id/files/:name",
    wrap(async (req, res) => {
      if (!deliveryFiles.includes(req.params.name))
        return res.status(404).json({ error: "文件不存在" });
      const path = join(
        root,
        ".local/deliveries",
        req.params.id,
        req.params.name,
      );
      await access(path);
      res.type(contentType(req.params.name));
      res.send(await readFile(path));
    }),
  );
  router.post(
    "/deliveries/:id/handoff",
    wrap(async (req, res) => {
      const job = platform.get("deliveryJob", req.params.id);
      if (!job) throw failure("任务不存在", 404);
      handoff ||= await createHandoffServer(root);
      res.json({
        url: handoff.create(job.post),
        message: "文章已交给隔离页面；未确认远端发布。",
      });
    }),
  );
  return {
    async close() {
      await closeBrowsers();
      handoff?.close();
    },
  };
}
