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
});
