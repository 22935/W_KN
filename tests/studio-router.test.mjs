import test from "node:test";
import assert from "node:assert/strict";
import {
  parseRoute,
  serializeRoute,
  resolveDocumentView,
} from "../apps/studio/src/lib/router.mjs";

test("空 hash 与会话 token 片段回到工作台首页", () => {
  assert.deepEqual(parseRoute("").view, "overview");
  assert.equal(parseRoute("#").view, "overview");
  const tokenized = parseRoute("#token=abc123");
  assert.equal(tokenized.view, "overview");
  assert.equal(tokenized.documentId, null);
});

test("内容库路由解析并恢复类型、项目、月份、搜索、排序与视图偏好", () => {
  const route = parseRoute(
    "#/library?kind=article&project=p1&month=1&scope=all&sort=title&search=%E7%AC%94%E8%AE%B0&view=grid",
  );
  assert.equal(route.view, "library");
  assert.equal(route.kind, "article");
  assert.equal(route.projectId, "p1");
  assert.equal(route.month, true);
  assert.equal(route.scope, "all");
  assert.equal(route.sort, "title");
  assert.equal(route.search, "笔记");
  assert.equal(route.layout, "grid");
});

test("项目路由映射到内容库并保留项目筛选", () => {
  const route = parseRoute("#/projects/%E8%AF%95%E9%AA%8C");
  assert.equal(route.view, "library");
  assert.equal(route.projectId, "试验");
});

test("文档路由解析文档 id 与来源，新建路由给出合法默认类型", () => {
  const doc = parseRoute("#/documents/doc-42?from=papers");
  assert.equal(doc.view, "editor");
  assert.equal(doc.documentId, "doc-42");
  assert.equal(doc.from, "papers");
  const fresh = parseRoute("#/documents/new?kind=paper");
  assert.equal(fresh.documentId, null);
  assert.equal(fresh.kind, "paper");
  const invalidKind = parseRoute("#/documents/new?kind=hack");
  assert.equal(invalidKind.kind, "article");
});

test("六项主导航均可直达", () => {
  for (const view of [
    "overview",
    "library",
    "write",
    "papers",
    "planner",
    "settings",
  ]) {
    assert.equal(parseRoute(`#/${view}`).view, view);
  }
  // 已移除的入口不再可直达，归入不存在页面。
  for (const removed of ["diagrams", "resources", "publish", "ai"]) {
    assert.equal(parseRoute(`#/${removed}`).view, "notfound");
  }
});

test("未知路径与残缺文档路径标记为不存在，不静默跳回首页", () => {
  assert.equal(parseRoute("#/does-not-exist").view, "notfound");
  assert.equal(parseRoute("#/documents").view, "notfound");
  assert.equal(parseRoute("#/projects").view, "notfound");
});

test("序列化保留可恢复信息并稳定排序", () => {
  const route = parseRoute(
    "#/library?kind=note&project=p1&month=1&sort=created&search=abc&view=grid",
  );
  assert.equal(
    serializeRoute(route),
    "#/projects/p1?kind=note&sort=created&search=abc&view=grid&month=1",
  );
  const doc = parseRoute("#/documents/doc-42?from=library");
  assert.equal(serializeRoute(doc), "#/documents/doc-42?from=library");
});

test("往返解析保持视图、筛选与文档身份", () => {
  const samples = [
    "#/overview",
    "#/library?kind=article&month=1",
    "#/documents/doc-7?from=library",
    "#/documents/new?kind=note&from=ai",
    "#/projects/p9",
    "#/publish",
    "#/settings",
  ];
  for (const hash of samples) {
    assert.deepEqual(parseRoute(serializeRoute(parseRoute(hash))), parseRoute(hash));
  }
});

test("文档 kind 与 format 决定进入编辑器还是阅读器", () => {
  assert.equal(resolveDocumentView("paper"), "reader");
  assert.equal(resolveDocumentView("paper", "markdown"), "reader");
  // 自写的 LaTeX 学术论文走编辑器源码工作区，而非阅读器。
  assert.equal(resolveDocumentView("paper", "latex"), "editor");
  assert.equal(resolveDocumentView("article"), "editor");
  assert.equal(resolveDocumentView("diagram"), "editor");
});
