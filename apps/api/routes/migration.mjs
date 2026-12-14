import {
  discoverCsdn,
  extractCsdnHtml,
  fetchRestricted,
  localizeImages,
} from "../../../packages/migration/index.mjs";
import {
  csdnArticleId,
  fromLegacy,
  isCsdnUrl,
  parseMarkdown,
} from "../../../packages/content/index.mjs";
import { failure, wrap } from "../http.mjs";
import { privateAssets, registerDiskAsset } from "../registry.mjs";

// Migration never overwrites an existing draft: a repeated source keeps local edits.
export function mountMigration(router, { platform, root }) {
  router.post(
    "/migration/discover",
    wrap(async (req, res) => {
      const articles = await discoverCsdn(String(req.body.url || ""));
      res.json({
        articles,
        message: articles.length
          ? "仅列出当前主页 HTML 中可发现的文章；历史文章请补充详情链接，不代表已扫描全部分页。"
          : "未找到可导入文章，主页可能使用动态加载或访问受限。可直接粘贴文章详情链接。",
      });
    }),
  );
  router.post(
    "/migration/import",
    wrap(async (req, res) => {
      const warnings = [];
      let post;
      if (req.body.format === "markdown") {
        post = parseMarkdown(
          String(req.body.content || ""),
          String(req.body.filename || ""),
        );
      } else {
        const source = String(req.body.url || "");
        if (!isCsdnUrl(source)) throw failure("请输入 CSDN 文章详情链接");
        let html = String(req.body.content || "");
        if (!html) {
          const result = await fetchRestricted(source);
          html = result.buffer.toString("utf8");
        }
        const extracted = extractCsdnHtml(html, source);
        post = extracted.post;
        warnings.push(...extracted.warnings);
      }
      const directory = privateAssets(root);
      if (req.body.downloadImages !== false) {
        const localized = await localizeImages(post, directory);
        post = localized.post;
        warnings.push(...localized.warnings);
        // Downloaded images become registered assets so previews and publishing resolve them.
        for (const file of localized.files)
          await registerDiskAsset(platform, directory, file, "CSDN 迁移");
      }
      const sourceId = csdnArticleId(post.source);
      const existing = sourceId
        ? platform
            .list("document")
            .find(
              (document) =>
                csdnArticleId(document.metadata.source) === sourceId,
            )
        : null;
      if (existing)
        return res.json({
          document: existing,
          duplicate: true,
          warnings,
          message: "该来源已导入，保留已有草稿，未覆盖本地修改。",
        });
      const assetIds = platform
        .list("asset")
        .filter((asset) =>
          post.body.includes(
            `/images/imported/${asset.key.replace("public:", "")}`,
          ),
        )
        .map((asset) => asset.id);
      const document = platform.saveDocument({
        ...fromLegacy(post),
        status: "draft",
        assetIds,
      });
      res.json({
        document,
        duplicate: false,
        warnings,
        message: "已导入本地草稿，请核对排版、日期与图片。",
      });
    }),
  );
}
