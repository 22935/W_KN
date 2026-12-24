export function getReaderState(metadata = {}) {
  const reader = metadata.reader || {};
  return {
    schemaVersion: 1,
    favorite: false,
    readingStatus: "unread",
    pdfAssetId: null,
    lastPage: 1,
    publication: "",
    itemType: "journalArticle",
    volume: "",
    issue: "",
    pages: "",
    language: "",
    ...reader,
    notes: (reader.notes || []).map((note) => ({
      ...note,
      tags: [...(note.tags || [])],
    })),
    bookmarks: (reader.bookmarks || []).map((bookmark) => ({ ...bookmark })),
    annotations: (reader.annotations || []).map((annotation) => ({
      ...annotation,
      points: (annotation.points || []).map((point) => [...point]),
    })),
  };
}

export function getReadingNotes(document) {
  const reader = getReaderState(document.metadata);
  const legacy = [
    ["structure", "结构笔记"],
    ["reading", "精读笔记"],
    ["body", "自由笔记"],
  ].flatMap(([key, title]) => {
    const content = key === "body" ? document.body : document.metadata[key];
    return content?.trim()
      ? [
          {
            id: "legacy-" + key,
            title,
            content,
            legacyKey: key,
            quote: "",
            color: "slate",
            kind: "note",
            tags: ["分层笔记"],
            createdAt: document.createdAt || document.updatedAt,
            updatedAt: document.updatedAt,
          },
        ]
      : [];
  });
  return [...reader.notes, ...legacy].sort((a, b) =>
    (b.updatedAt || "").localeCompare(a.updatedAt || ""),
  );
}

export function makeCitation(document) {
  const { authors, year, doi } = document.metadata;
  const publication = getReaderState(document.metadata).publication;
  return [
    authors,
    year ? "(" + year + ")" : "",
    document.title + ".",
    publication,
    doi
      ? "https://doi.org/" + doi.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "")
      : "",
  ]
    .filter(Boolean)
    .join(" ");
}

export function toCslRecord(document) {
  const reader = getReaderState(document.metadata);
  const types = {
    journalArticle: "article-journal",
    conferencePaper: "paper-conference",
    preprint: "article",
    book: "book",
    thesis: "thesis",
    report: "report",
    document: "document",
  };
  const record = {
    id: document.id || "local-paper",
    type: types[reader.itemType],
    title: document.title,
  };
  const authors = (document.metadata.authors || "")
    .split(/[;；、]/)
    .map((author) => author.trim())
    .filter(Boolean);
  if (authors.length) record.author = authors.map((literal) => ({ literal }));
  if (/^\d{4}$/.test(document.metadata.year || ""))
    record.issued = { "date-parts": [[Number(document.metadata.year)]] };
  if (document.metadata.doi)
    record.DOI = document.metadata.doi.replace(
      /^https?:\/\/(?:dx\.)?doi\.org\//i,
      "",
    );
  for (const [source, target] of [
    ["publication", "container-title"],
    ["volume", "volume"],
    ["issue", "issue"],
    ["pages", "page"],
    ["language", "language"],
  ])
    if (reader[source]) record[target] = reader[source];
  if (/^https?:\/\//i.test(document.metadata.source || ""))
    record.URL = document.metadata.source;
  return record;
}

export function exportReadingNotes(document) {
  const lines = ["# " + document.title, "", makeCitation(document), ""];
  if (document.metadata.overview?.trim())
    lines.push("## 阅读概览", "", document.metadata.overview, "");
  for (const note of getReadingNotes(document)) {
    lines.push("## " + note.title, "");
    if (note.page) lines.push("定位：第 " + note.page + " 页", "");
    if (note.quote)
      lines.push(...note.quote.split("\n").map((line) => "> " + line), "");
    lines.push(note.content, "");
    if (note.tags.length) lines.push("标签：" + note.tags.join(" / "), "");
  }
  const reader = getReaderState(document.metadata);
  const marks = reader.annotations.filter((item) => item.text.trim());
  if (marks.length) {
    const labels = {
      pen: "画笔",
      highlight: "高亮",
      rect: "框选",
      arrow: "箭头",
      text: "文字批注",
    };
    lines.push("## 页内绘制批注", "");
    for (const mark of marks)
      lines.push(
        "- 第 " +
          mark.page +
          " 页 · " +
          (labels[mark.kind] || mark.kind) +
          "：" +
          mark.text.trim(),
      );
    lines.push("");
  }
  return lines.join("\n");
}

export function makeTranslationPrompt(text, language, document) {
  return (
    "请将以下论文片段翻译为" +
    language +
    "，保持术语、公式、引用和段落结构；不补造原文没有的结论。\n\n文献：" +
    document.title +
    "\n\n原文：\n" +
    text
  );
}
