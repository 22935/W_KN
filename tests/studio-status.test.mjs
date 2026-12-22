import test from "node:test";
import assert from "node:assert/strict";
import {
  lifecycleAxis,
  deliveryAxis,
  saveAxis,
  statusSummary,
} from "../apps/studio/src/lib/status.mjs";

const doc = (changes = {}) => ({
  status: "draft",
  version: 12,
  metadata: {},
  ...changes,
});

test("生命周期三态互不混淆", () => {
  assert.equal(lifecycleAxis(doc()).id, "draft");
  assert.equal(lifecycleAxis(doc({ status: "ready" })).id, "ready");
  assert.equal(lifecycleAxis(doc({ status: "archived" })).id, "archived");
  assert.equal(lifecycleAxis(null).id, "draft");
});

test("交付轴只在有证据时推进，publicId 不等于已上线", () => {
  assert.equal(deliveryAxis(doc()).id, "none");
  assert.equal(
    deliveryAxis(doc({ metadata: { publicId: "p1" } })).id,
    "exported",
  );
  assert.equal(
    deliveryAxis(doc({ metadata: { publicId: "p1" } }), { synced: true }).id,
    "synced",
  );
  assert.equal(
    deliveryAxis(doc({ metadata: { publicId: "p1" } }), { verified: true }).id,
    "verified",
  );
  assert.equal(deliveryAxis(doc(), { manual: true }).id, "manual");
});

test("编辑保存轴按严重度优先级派生", () => {
  assert.equal(saveAxis().id, "saved");
  assert.equal(saveAxis({ dirty: true }).id, "dirty");
  assert.equal(saveAxis({ dirty: true, saving: true }).id, "saving");
  assert.equal(saveAxis({ offline: true, dirty: true }).id, "offline");
  assert.equal(saveAxis({ conflict: true, offline: true }).id, "conflict");
  assert.equal(saveAxis({ recovered: true }).id, "recovered");
});

test("汇总同时表达三轴，不互相替代", () => {
  const summary = statusSummary(
    doc({ status: "ready", metadata: { publicId: "p1" } }),
    { synced: true },
    { dirty: true },
  );
  assert.equal(summary, "就绪 · 有未保存修改 v12 · 已推送，待核验");
});

test("规划能力不伪造成功：无公开证据时不显示上线", () => {
  const summary = statusSummary(doc({ status: "ready" }));
  assert.match(summary, /未交付/);
  assert.doesNotMatch(summary, /已上线|已核验上线/);
});
