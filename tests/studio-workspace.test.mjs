import test from "node:test";
import assert from "node:assert/strict";
import {
  getDashboardData,
  getRecentItems,
  relativeDate,
} from "../apps/studio/src/lib/workspace.mjs";

const now = new Date("2026-11-28T12:00:00+08:00");
const doc = (id, changes = {}) => ({
  id,
  title: id,
  kind: "article",
  status: "draft",
  metadata: {},
  tags: [],
  description: "",
  projectId: null,
  createdAt: "2026-10-01T00:00:00Z",
  updatedAt: "2026-11-27T04:00:00Z",
  version: 1,
  ...changes,
});
const state = {
  documents: [
    doc("older"),
    doc("export", { metadata: { publicId: "public-export" }, status: "ready" }),
    doc("ready", { status: "ready", projectId: "project-one" }),
    doc("latest", { kind: "note", updatedAt: "2026-11-28T01:00:00Z" }),
    doc("archived", { status: "archived", updatedAt: "2026-11-28T03:00:00Z" }),
    doc("example", {
      metadata: { sample: true },
      updatedAt: "2026-11-28T04:00:00Z",
    }),
    doc("invalid", { updatedAt: "invalid" }),
    doc("reading", { kind: "paper", status: "ready" }),
  ],
  projects: [
    {
      id: "project-one",
      name: "真实项目",
      description: "项目说明",
      updatedAt: "2026-11-28T00:00:00Z",
    },
  ],
  assets: [],
  tasks: [
    { id: "pending", status: "pending", title: "待整理结果" },
    { id: "done", status: "manual-complete", title: "已归档结果" },
  ],
};

test("继续任务选取最新的非归档真实文档，不选示例", () => {
  assert.equal(getDashboardData(state, now).continuing.id, "latest");
});

test("统计排除示例，公开导出不命名为已发布，本月按更新文档计数", () => {
  const result = getDashboardData(state, now);
  assert.equal(result.counts.total, 7);
  assert.equal(result.counts.exported, 1);
  assert.equal(result.counts.monthUpdated, 6);
  assert.equal(result.counts.projects, 1);
  assert.equal("published" in result.counts, false);
});

test("待处理仅统计可交付就绪文档和真实待整理记录，不推断部署失败", () => {
  const result = getDashboardData(state, now);
  assert.deepEqual(
    result.readyDocuments.map((item) => item.id),
    ["ready"],
  );
  assert.deepEqual(
    result.pendingTasks.map((item) => item.id),
    ["pending"],
  );
  assert.equal(result.attentionCount, 2);
});

test("最近内容支持类型和项目视图，日期异常放末尾", () => {
  assert.deepEqual(
    getRecentItems(state, "note").map((item) => item.id),
    ["latest"],
  );
  assert.deepEqual(
    getRecentItems(state, "project").map((item) => item.id),
    ["project-one"],
  );
  assert.equal(getRecentItems(state, "all").at(-1).id, "invalid");
  assert.equal(
    getRecentItems(state, "all").some((item) => item.id === "example"),
    false,
  );
});

test("空库和异常日期返回可理解的空值，不制造示例成果", () => {
  const empty = { documents: [], projects: [], tasks: [], assets: [] };
  assert.equal(getDashboardData(empty, now).continuing, null);
  assert.equal(getDashboardData(empty, now).attentionCount, 0);
  assert.deepEqual(getRecentItems(empty, "all"), []);
  assert.equal(relativeDate("invalid", now), "时间未知");
  assert.match(relativeDate(now.toISOString(), now), /^今天/);
});
