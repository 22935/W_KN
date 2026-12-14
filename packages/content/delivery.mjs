import { z } from "zod";

// Platform identifiers are the single source shared by schemas and delivery selectors.
export const platformIds = ["csdn", "juejin", "zhihu", "wechat"];

// Delivery never claims a remote result: preparation is not publication.
export const deliveryStatuses = [
  "queued",
  "running",
  "prepared",
  "needs-manual",
  "needs-review",
  "needs-verification",
  "failed",
  "confirmed-by-author",
];

const text = z.string().max(2000000);

// A delivery keeps its own snapshot of the post, so later edits never rewrite history.
export const deliveryPostSchema = z.object({
  title: z.string().trim().min(1, "请填写标题").max(200),
  body: text,
  date: z.string().max(30),
  description: z.string().max(500).default(""),
  category: z.string().max(60).default("随笔手记"),
  tags: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  cover: z.string().max(2000).default(""),
  source: z.string().max(2000).default(""),
  sample: z.boolean().default(false),
  featured: z.boolean().default(false),
});

export const accountSchema = z.object({
  platform: z.enum(platformIds, "平台无效"),
  name: z.string().trim().min(1, "请填写账号备注名").max(60),
});

export const deliverySchema = z.object({
  accountId: z.string().uuid(),
  accountName: z.string().trim().min(1).max(60),
  platform: z.enum(platformIds),
  title: z.string().trim().min(1).max(200),
  hash: z.string().regex(/^[a-f0-9]{16}$/),
  status: z.enum(deliveryStatuses).default("queued"),
  mode: z.enum(["package", "browser"]).default("package"),
  documentId: z.string().uuid().nullable().default(null),
  post: deliveryPostSchema,
  warnings: z.array(z.string().max(500)).max(50).default([]),
  message: z.string().max(1000).default(""),
  remoteUrl: z.string().max(2000).nullable().default(null),
  confirmedAt: z.string().datetime({ offset: true }).nullable().default(null),
});
