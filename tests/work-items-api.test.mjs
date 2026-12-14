import test from "node:test";
import assert from "node:assert/strict";
import { startPlatformServer } from "./helpers/platform-server.mjs";

test(
  "任务 API：独立实体、鉴权、引用与过期保存删除保护",
  { timeout: 90000 },
  async (t) => {
    const { origin, request } = await startPlatformServer(t);
    const initial = (await request("/state")).data;
    assert.deepEqual(initial.workItems, []);
    assert.equal(
      (await fetch(origin + "/api/v1/work-items/missing")).status,
      401,
    );
    assert.equal(
      (
        await fetch(origin + "/api/v1/work-items", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: "未授权" }),
        })
      ).status,
      401,
    );
    assert.equal(
      (
        await request("/work-items", {
          title: "坏日期",
          scheduledDate: "2026-02-30",
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await request("/work-items", {
          title: "仅有时间",
          scheduledTime: "09:00",
        })
      ).status,
      400,
    );
    assert.equal(
      (await request("/work-items", { title: "空关联", documentId: "" }))
        .status,
      400,
    );
    const project = (await request("/projects", { name: "任务测试项目" })).data;
    const doc = (
      await request("/documents", { title: "任务关联文献", kind: "paper" })
    ).data;
    const first = await request("/work-items", {
      title: "精读方法",
      projectId: project.id,
      documentId: doc.id,
      scheduledDate: "2026-11-30",
      scheduledTime: "09:30",
      completedAt: "2000-01-01T00:00:00Z",
    });
    assert.equal(first.status, 200);
    const item = first.data;
    assert.equal(item.completedAt, null);
    assert.equal((await request("/state")).data.tasks.length, 0);
    assert.equal(
      (await request("/work-items/" + item.id)).data.title,
      item.title,
    );
    assert.equal(
      (
        await request(
          "/work-items/" + item.id,
          { ...item, title: "缺版本" },
          "PUT",
        )
      ).status,
      400,
    );
    const saved = (
      await request(
        "/work-items/" + item.id,
        { ...item, status: "done", expectedVersion: item.version },
        "PUT",
      )
    ).data;
    assert.equal(saved.status, "done");
    assert.ok(saved.completedAt);
    assert.equal(
      (
        await request(
          "/work-items/" + item.id,
          { ...item, expectedVersion: item.version },
          "PUT",
        )
      ).status,
      409,
    );
    assert.equal(
      (
        await request(
          "/work-items/" + item.id,
          { expectedVersion: item.version },
          "DELETE",
        )
      ).status,
      409,
    );
    assert.equal(
      (await request("/work-items/" + item.id, {}, "DELETE")).status,
      400,
    );
    assert.equal(
      (await request("/documents/" + doc.id, undefined, "DELETE")).status,
      409,
    );
    assert.equal(
      (await request("/projects/" + project.id, undefined, "DELETE")).status,
      409,
    );
    assert.equal(
      (
        await request(
          "/work-items/" + item.id,
          { ...saved, documentId: "missing", expectedVersion: saved.version },
          "PUT",
        )
      ).status,
      400,
    );
    assert.equal(
      (
        await request(
          "/work-items/" + item.id,
          { expectedVersion: saved.version },
          "DELETE",
        )
      ).status,
      200,
    );
    assert.equal((await request("/work-items/" + item.id)).status, 404);
    assert.equal(
      (
        await request(
          "/work-items/" + item.id,
          { ...saved, expectedVersion: saved.version },
          "PUT",
        )
      ).status,
      404,
    );
    assert.equal(
      (await request("/documents/" + doc.id, undefined, "DELETE")).status,
      200,
    );
    assert.equal(
      (await request("/projects/" + project.id, undefined, "DELETE")).status,
      200,
    );
    assert.equal((await request("/state")).data.workItems.length, 0);
  },
);
