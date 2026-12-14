import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { fromLegacy } from "../../packages/content/index.mjs";
import { listPublicPosts } from "../../packages/publishers/index.mjs";
import { registerDiskAsset, privateAssets, publicAssets } from "./registry.mjs";

const imagePattern = /^[a-f0-9]{24}\.(png|jpg|gif|webp|avif)$/;

// Public repository content is imported once so the workspace and the site never diverge.
export async function seedPlatform(platform, root) {
  for (const filename of await readdir(privateAssets(root)).catch(() => [])) {
    if (!imagePattern.test(filename)) continue;
    await registerDiskAsset(
      platform,
      privateAssets(root),
      filename,
      "本机资源",
    );
  }
  const publicIds = new Map();
  for (const filename of await readdir(publicAssets(root)).catch(() => [])) {
    if (!imagePattern.test(filename)) continue;
    const asset = await registerDiskAsset(
      platform,
      publicAssets(root),
      `public:${filename}`,
      "CSDN 迁移",
    );
    publicIds.set(filename, asset.id);
  }
  for (const post of (await listPublicPosts(root)).filter(
    (post) => !post.draft,
  )) {
    const existing = platform
      .list("document")
      .find(
        (document) =>
          document.metadata.publicId === post.id ||
          (post.source &&
            document.metadata.source?.replace(/\/$/, "") ===
              post.source.replace(/\/$/, "")),
      );
    if (existing) {
      if (!existing.metadata.publicId)
        platform.saveDocument(
          {
            ...existing,
            metadata: { ...existing.metadata, publicId: post.id },
          },
          existing.id,
          existing.version,
        );
      continue;
    }
    const assetIds = [
      ...new Set(
        [
          ...post.body.matchAll(
            /(?:assets\/imported|images\/imported)\/([a-f0-9]{24}\.[a-z]+)/g,
          ),
        ]
          .map((match) => publicIds.get(match[1]))
          .filter(Boolean),
      ),
    ];
    const document = platform.saveDocument({
      ...fromLegacy({ ...post, publicId: post.id }),
      assetIds,
      status: "ready",
    });
    platform.save(
      "document",
      { ...document, publishedVersion: document.version },
      document.id,
      document.version,
    );
  }
  if (!platform.setting("templates-seeded", false)) {
    for (const value of [
      {
        title: "技术文章 · 从问题到实践",
        kind: "writing",
        description: "内置写作模板",
        body: "## 问题与背景\n\n## 核心思路\n\n## 公式与图解\n\n## 实现与实验\n\n## 小结与参考",
      },
      {
        title: "模型训练流程",
        kind: "mermaid",
        description: "内置图解模板",
        body: "flowchart LR\n  A[数据集] --> B[预处理]\n  B --> C[模型训练]\n  C --> D[验证与评估]\n  D --> E[部署与反馈]",
      },
      {
        title: "学术润色",
        kind: "prompt",
        description: "保留术语、公式和引用，提升表达清晰度",
        body: "请润色以下学术内容。保留原意、术语、数学公式和引用，不添加未经证实的结论。先给出修改建议，再给出修订正文。",
      },
      {
        title: "论文结构阅读",
        kind: "prompt",
        description: "从研究问题、方法、实验和局限组织笔记",
        body: "根据提供的论文片段，分别整理研究问题、核心方法、证据与实验、局限和待核对内容。没有原文依据的部分明确标为未知。",
      },
    ])
      platform.save("template", value);
    platform.set("templates-seeded", true);
  }
}
