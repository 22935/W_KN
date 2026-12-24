import { z } from "zod";

const id = z.string().uuid();
const page = z.number().int().min(1).max(100000);
export const paperNoteSchema = z
  .object({
    id,
    title: z.string().trim().min(1).max(200),
    content: z.string().max(200000).default(""),
    quote: z.string().max(30000).default(""),
    page: page.optional(),
    assetId: id.optional(),
    color: z.enum(["green", "orange", "slate"]).default("green"),
    kind: z.enum(["note", "translation"]).default("note"),
    tags: z.array(z.string().trim().min(1).max(60)).max(8).default([]),
    createdAt: z.string().datetime({ offset: true }),
    updatedAt: z.string().datetime({ offset: true }),
  })
  .superRefine((note, context) => {
    if (Boolean(note.page) !== Boolean(note.assetId))
      context.addIssue({
        code: "custom",
        message: "页码定位必须关联具体 PDF 资源",
        path: ["assetId"],
      });
  });

const unit = z.number().min(0).max(1);
const point = z.tuple([unit, unit]);
export const paperAnnotationSchema = z
  .object({
    id,
    assetId: id,
    page,
    kind: z.enum(["pen", "highlight", "rect", "arrow", "text"]),
    color: z.enum(["yellow", "green", "red", "blue"]).default("yellow"),
    // 归一化线宽（相对页面宽度），缩放后保持与原文比例一致。
    strokeWidth: z.number().min(0.001).max(0.03).default(0.004),
    // 以未旋转页面为基准的归一化坐标，渲染时按当前旋转角度换算。
    points: z.array(point).min(1).max(400),
    text: z.string().max(2000).default(""),
    createdAt: z.string().datetime({ offset: true }),
    updatedAt: z.string().datetime({ offset: true }),
  })
  .superRefine((annotation, context) => {
    if (annotation.kind === "text") {
      if (annotation.points.length !== 1)
        context.addIssue({
          code: "custom",
          message: "文字批注需要一个定位点",
          path: ["points"],
        });
      return;
    }
    if (annotation.points.length < 2)
      context.addIssue({
        code: "custom",
        message: "绘制批注至少需要两个点",
        path: ["points"],
      });
  });

export const paperReaderSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  favorite: z.boolean().default(false),
  readingStatus: z.enum(["unread", "reading", "done"]).default("unread"),
  pdfAssetId: id.nullable().default(null),
  lastPage: page.default(1),
  publication: z.string().max(500).default(""),
  itemType: z
    .enum([
      "journalArticle",
      "conferencePaper",
      "preprint",
      "book",
      "thesis",
      "report",
      "document",
    ])
    .default("journalArticle"),
  volume: z.string().max(100).default(""),
  issue: z.string().max(100).default(""),
  pages: z.string().max(100).default(""),
  language: z.string().max(100).default(""),
  notes: z.array(paperNoteSchema).max(500).default([]),
  bookmarks: z
    .array(
      z.object({
        id,
        assetId: id,
        page,
        label: z.string().trim().min(1).max(180),
      }),
    )
    .max(1000)
    .default([]),
  annotations: z.array(paperAnnotationSchema).max(2000).default([]),
});
