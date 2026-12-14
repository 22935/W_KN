import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { startPlatformServer } from "./helpers/platform-server.mjs";

test("本地 API：会话保护、单一 API 面、来源去重、多账号分发与最终状态", async (t) => {
  const server = await startPlatformServer(t, "yanshan-api-");
  const token = new URL(server.url).hash.slice(1).split("=")[1];
  const request = server.request;

  assert.equal((await fetch(server.origin + "/api/v1/state")).status, 401);
  const cross = await fetch(server.origin + "/api/v1/state", {
    headers: {
      Authorization: `Bearer ${token}`,
      Origin: "https://evil.example",
    },
  });
  assert.equal(cross.status, 403);
  // The removed legacy surface answers 404 even with a valid session.
  assert.equal(
    (
      await fetch(server.origin + "/api/state", {
        headers: { Authorization: `Bearer ${token}` },
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await fetch(server.origin + "/legacy/", {
        headers: { Authorization: `Bearer ${token}` },
      })
    ).status,
    404,
  );

  const source = "https://blog.csdn.net/author/article/details/12345/";
  const markdown = `---\ntitle: 迁移文章\ndate: 2024-03-02\nsource: ${source}\n---\n\n原始内容。`;
  const first = await request("/migration/import", {
    format: "markdown",
    content: markdown,
    downloadImages: false,
  });
  assert.equal(first.data.duplicate, false);
  const second = await request("/migration/import", {
    format: "markdown",
    content: markdown
      .replace("原始内容", "不同内容")
      .replace("/12345/", "/12345"),
    downloadImages: false,
  });
  assert.equal(second.data.duplicate, true);
  assert.equal(first.data.document.id, second.data.document.id);
  assert.equal(second.data.document.body, first.data.document.body);
  // A migrated draft stays private: nothing reaches the public directory.
  assert.deepEqual(await readdir(join(server.root, "src/content/posts")), []);

  const a = (await request("/accounts", { platform: "csdn", name: "账号一" }))
    .data;
  const b = (await request("/accounts", { platform: "csdn", name: "账号二" }))
    .data;
  assert.notEqual(a.id, b.id);
  const platforms = (await request("/delivery/platforms")).data;
  assert.ok(platforms.some((entry) => entry.id === "csdn"));

  const delivery = await request("/deliveries", {
    documentId: first.data.document.id,
    accounts: [a.id, b.id],
    mode: "package",
  });
  assert.equal(delivery.data.jobs.length, 2);
  let jobs = [];
  for (let i = 0; i < 40; i++) {
    jobs = (await request("/deliveries")).data;
    if (jobs.length === 2 && jobs.every((job) => job.status === "prepared"))
      break;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.equal(jobs.length, 2);
  assert.ok(jobs.every((job) => job.status === "prepared"));
  assert.ok(jobs.every((job) => !job.remoteUrl));
  const duplicate = await request("/deliveries", {
    documentId: first.data.document.id,
    accounts: [a.id, b.id],
    mode: "package",
  });
  assert.ok(duplicate.data.jobs.every((job) => job.reused));

  const manifest = await fetch(
    `${server.origin}/api/v1/deliveries/${jobs[0].id}/files/manifest.json`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  assert.equal(manifest.status, 200);
  assert.equal(
    (await manifest.text()).includes("文件准备完成不代表远端已保存或发布"),
    true,
  );

  const wrong = await request(`/deliveries/${jobs[0].id}/confirm`, {
    url: "https://juejin.cn/post/12345",
  });
  assert.equal(wrong.status, 400);
  const confirm = await request(`/deliveries/${jobs[0].id}/confirm`, {
    url: "https://blog.csdn.net/a/article/details/12345",
  });
  assert.equal(confirm.data.status, "confirmed-by-author");
  assert.match(confirm.data.message, /未独立/);

  const handoff = await request(`/deliveries/${jobs[0].id}/handoff`, {});
  assert.equal(handoff.status, 200);
  assert.notEqual(new URL(handoff.data.url).port, new URL(server.origin).port);
  const handoffPage = await (await fetch(handoff.data.url)).text();
  assert.ok(!handoffPage.includes(token));

  const published = await request(
    `/documents/${first.data.document.id}/publish`,
    {
      expectedVersion: first.data.document.version,
    },
  );
  assert.equal(published.status, 200);
  assert.ok(
    (await readFile(join(server.root, published.data.file), "utf8")).includes(
      "迁移文章",
    ),
  );
  const sync = await request("/publish/sync", {});
  assert.equal(sync.status, 400);
  assert.match(sync.data.error, /Git/);
});
