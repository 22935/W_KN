import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { documentSchema, toLegacy } from "../packages/content/index.mjs";
import { openPlatform } from "../packages/storage/index.mjs";
import {
  getReaderState,
  getReadingNotes,
  makeCitation,
  toCslRecord,
  exportReadingNotes,
  makeTranslationPrompt,
} from "../apps/studio/src/lib/paper-reader.mjs";

const pdfId = randomUUID();
const note = {
  id: randomUUID(),
  title: "关于方法的理解",
  content: "保留 **Markdown** 与 $x^2$。",
  quote: "A source quote",
  page: 2,
  assetId: pdfId,
  color: "green",
  kind: "note",
  tags: ["方法"],
  createdAt: "2026-11-30T03:00:00.000Z",
  updatedAt: "2026-11-30T03:00:00.000Z",
};
const annotation = {
  id: randomUUID(),
  assetId: pdfId,
  page: 2,
  kind: "text",
  color: "yellow",
  strokeWidth: 0.005,
  points: [[0.4, 0.25]],
  text: "重点：方法假设",
  createdAt: "2026-11-30T03:00:00.000Z",
  updatedAt: "2026-11-30T03:00:00.000Z",
};
const base = {
  title: "Reading a real paper",
  kind: "paper",
  body: "旧自由笔记",
  metadata: {
    authors: "Alice; Bob",
    year: "2024",
    doi: "10.1234/example",
    structure: "旧结构笔记",
    overview: "原来的概览",
    reader: {
      schemaVersion: 1,
      favorite: true,
      readingStatus: "reading",
      pdfAssetId: pdfId,
      lastPage: 2,
      notes: [note],
      bookmarks: [
        { id: randomUUID(), assetId: pdfId, page: 2, label: "方法章节" },
      ],
      annotations: [annotation],
      publication: "A Research Journal",
      itemType: "journalArticle",
    },
  },
};

test("阅读契约保留笔记、书签、收藏与元信息，同时兼容旧文档", () => {
  const doc = documentSchema.parse(base);
  assert.equal(doc.metadata.reader.notes[0].content, note.content);
  assert.equal(doc.metadata.reader.bookmarks[0].page, 2);
  assert.equal(doc.metadata.reader.favorite, true);
  assert.equal(doc.metadata.reader.annotations[0].text, annotation.text);
  assert.equal(
    documentSchema.parse({ title: "旧论文", kind: "paper" }).metadata.reader,
    undefined,
  );
  assert.equal(
    documentSchema.safeParse({
      ...base,
      metadata: { reader: { ...base.metadata.reader, lastPage: 0 } },
    }).success,
    false,
  );
});

test("页内批注校验类型、点数、归一化坐标与线宽，并保持副本隔离", () => {
  const withAnnotation = (patch) => ({
    ...base,
    metadata: {
      ...base.metadata,
      reader: {
        ...base.metadata.reader,
        annotations: [{ ...annotation, ...patch }],
      },
    },
  });
  assert.equal(
    documentSchema.safeParse(
      withAnnotation({
        points: [
          [0.2, 0.3],
          [0.3, 0.4],
        ],
      }),
    ).success,
    false,
    "文字批注只能有一个定位点",
  );
  assert.equal(
    documentSchema.safeParse(
      withAnnotation({ kind: "pen", text: "", points: [[0.4, 0.25]] }),
    ).success,
    false,
    "绘制批注至少需要两个点",
  );
  assert.equal(
    documentSchema.safeParse(
      withAnnotation({
        kind: "pen",
        text: "",
        points: [
          [0.4, 0.25],
          [1.2, 0.3],
        ],
      }),
    ).success,
    false,
    "坐标必须归一化到页面范围",
  );
  assert.equal(
    documentSchema.safeParse(withAnnotation({ strokeWidth: 0.2 })).success,
    false,
    "线宽受契约上限约束",
  );
  assert.equal(
    documentSchema.safeParse(
      withAnnotation({
        kind: "highlight",
        color: "red",
        text: "",
        points: [
          [0.1, 0.1],
          [0.5, 0.2],
          [0.8, 0.4],
        ],
      }),
    ).success,
    true,
  );
  const state = getReaderState(base.metadata);
  state.annotations[0].points[0][0] = 0.99;
  assert.equal(base.metadata.reader.annotations[0].points[0][0], 0.4);
});

test("页码笔记必须绑定具体 PDF，公开导出不带私人阅读元数据", () => {
  const invalid = { ...note, assetId: undefined };
  assert.equal(
    documentSchema.safeParse({
      ...base,
      metadata: { reader: { notes: [invalid] } },
    }).success,
    false,
  );
  assert.equal(
    "reader" in
      toLegacy({ ...documentSchema.parse(base), createdAt: note.createdAt }),
    false,
  );
});

test("旧分层笔记和新卡片统一展示，不改写原文也不重复概览", () => {
  const doc = {
    ...base,
    id: randomUUID(),
    updatedAt: "2026-11-29T01:00:00.000Z",
    tags: ["DMD"],
  };
  const original = JSON.stringify(doc);
  const notes = getReadingNotes(doc);
  assert.ok(notes.some((item) => item.content === note.content));
  assert.ok(
    notes.some(
      (item) => item.legacyKey === "structure" && item.content === "旧结构笔记",
    ),
  );
  assert.ok(notes.some((item) => item.legacyKey === "body"));
  assert.equal(notes.filter((item) => item.content === "原来的概览").length, 0);
  assert.equal(JSON.stringify(doc), original);
  assert.equal(getReaderState({}).favorite, false);
});

test("引用与笔记可导出为可积累的真实内容，翻译提示不冒充模型调用", () => {
  const doc = {
    ...base,
    id: "paper-one",
    tags: ["DMD"],
    updatedAt: note.updatedAt,
  };
  const csl = toCslRecord(doc);
  assert.equal(csl.type, "article-journal");
  assert.deepEqual(csl.author, [{ literal: "Alice" }, { literal: "Bob" }]);
  assert.equal(csl.DOI, "10.1234/example");
  assert.match(makeCitation(doc), /Reading a real paper/);
  const markdown = exportReadingNotes(doc);
  assert.match(markdown, /旧结构笔记/);
  assert.match(markdown, /第 2 页/);
  assert.match(markdown, /保留 \*\*Markdown\*\*/);
  assert.match(markdown, /页内绘制批注/);
  assert.match(markdown, /第 2 页 · 文字批注：重点：方法假设/);
  assert.match(
    makeTranslationPrompt("source selection", "中文", doc),
    /source selection/,
  );
});

test("仅被页内批注引用的 PDF 资源同样纳入资源保护", async () => {
  const directory = await mkdtemp(join(tmpdir(), "yanshan-annotation-"));
  let storage;
  try {
    storage = await openPlatform(directory);
    storage.save(
      "asset",
      {
        name: "annotated.pdf",
        mime: "application/pdf",
        key: "annotated.pdf",
        size: 100,
      },
      pdfId,
    );
    const saved = storage.saveDocument({
      ...base,
      assetIds: [],
      metadata: { reader: { annotations: [annotation] } },
    });
    assert.ok(saved.assetIds.includes(pdfId));
    assert.equal(
      saved.metadata.reader.annotations[0].points[0][0],
      annotation.points[0][0],
    );
    assert.throws(
      () => storage.remove("asset", pdfId),
      (error) => error.status === 409,
    );
  } finally {
    storage?.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("阅读数据经 SQLite 保存、冲突检测和重新打开，页码引用保护资源", async () => {
  const directory = await mkdtemp(join(tmpdir(), "yanshan-reader-"));
  let storage;
  try {
    storage = await openPlatform(directory);
    storage.save(
      "asset",
      {
        name: "paper.pdf",
        mime: "application/pdf",
        key: "paper.pdf",
        size: 100,
      },
      pdfId,
    );
    const saved = storage.saveDocument({ ...base, assetIds: [] });
    assert.ok(saved.assetIds.includes(pdfId));
    assert.equal(saved.metadata.reader.notes[0].page, 2);
    assert.throws(
      () => storage.remove("asset", pdfId),
      (error) => error.status === 409,
    );
    const updated = storage.saveDocument(
      {
        ...saved,
        metadata: {
          ...saved.metadata,
          reader: { ...saved.metadata.reader, favorite: false },
        },
      },
      saved.id,
      saved.version,
    );
    assert.throws(
      () => storage.saveDocument(saved, saved.id, saved.version),
      (error) => error.status === 409,
    );
    storage.close();
    storage = await openPlatform(directory);
    assert.equal(
      storage.get("document", updated.id).metadata.reader.favorite,
      false,
    );
    assert.equal(
      storage.get("document", updated.id).metadata.reader.notes[0].quote,
      note.quote,
    );
  } finally {
    storage?.close();
    await rm(directory, { recursive: true, force: true });
  }
});
