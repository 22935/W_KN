import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import {
  validatePost,
  postMarkdown,
  parseMarkdown,
  renderMarkdown,
  csdnArticleId,
  versionHash,
} from "../packages/content/markdown.mjs";
import {
  extractCsdnHtml,
  allowedRemote,
  localizeImages,
} from "../packages/migration/index.mjs";
import { writePublicPost } from "../packages/publishers/publish.mjs";
import { openPlatform } from "../packages/storage/index.mjs";
import {
  validateRemoteLink,
  makeDelivery,
} from "../packages/delivery/index.mjs";
import { createHandoffServer } from "../packages/delivery/handoff.mjs";
import { saveUploadedImage } from "../packages/storage/assets.mjs";
import { unzipSync } from "fflate";

const sample = {
  title: "测试：代码与中文",
  date: "2026-11-14",
  description: "一段摘要",
  category: "技术探索",
  tags: ["Node"],
  body: "## 标题\n\n```js\nconst value = 1;\n```",
};
const html =
  '<html><head><meta name="description" content="原始摘要"></head><h1 id="articleContentId">迁移测试</h1><div class="article-info-box"><span class="time">发布于 2023-02-06 12:30</span></div><a class="tag-link">JavaScript</a><div id="content_views"><h2>正文标题</h2><p>足够长的文章正文，用于验证迁移的内容是否正确。</p><pre><code>const a = 1;</code></pre><script>alert(1)</script><table><thead><tr><th>列</th></tr></thead><tbody><tr><td>值</td></tr></tbody></table></div></html>';
async function temporary(t) {
  const dir = await mkdtemp(join(tmpdir(), "wkn-test-"));
  t.after(async () => {
    assert.ok(resolve(dir).startsWith(resolve(tmpdir()) + sep));
    assert.ok(dir.includes("wkn-test-"));
    await rm(dir, { recursive: true, force: true });
  });
  return dir;
}

test("Markdown 元数据与代码可以无损往返", () => {
  const post = parseMarkdown(postMarkdown(sample));
  assert.equal(post.title, sample.title);
  assert.equal(post.date, "2026-11-14");
  assert.equal(post.body.trim(), sample.body);
  assert.deepEqual(post.tags, ["Node"]);
});
test("无 Front Matter 的 Markdown 从一级标题或文件名推导标题", () => {
  assert.equal(parseMarkdown("# 自己的文章\n\n正文").title, "自己的文章");
  assert.equal(parseMarkdown("没有标题的正文", "文件名.md").title, "文件名");
});
test("拒绝错误日期与空标题", () => {
  assert.throws(() => validatePost({ ...sample, date: "2026-02-30" }), /日期/);
  assert.throws(() => validatePost({ ...sample, title: " " }), /标题/);
});
test("CSDN ID 忽略查询参数和结尾斜线", () => {
  assert.equal(
    csdnArticleId(
      "https://blog.csdn.net/author/article/details/12345/?from=search",
    ),
    "12345",
  );
  assert.equal(
    csdnArticleId("https://evil.example/author/article/details/12345"),
    null,
  );
});
test("渲染预览移除脚本、事件和 javascript URL", () => {
  const result = renderMarkdown(
    '<script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">链接</a>\n\n[x](javascript:alert%281%29)',
  );
  assert.ok(!result.includes("<script"));
  assert.ok(!result.includes("onerror"));
  assert.ok(!/href\s*=\s*["']javascript:/i.test(result));
});
test("私有与伪造远端地址不在抓取白名单", () => {
  for (const url of [
    "http://blog.csdn.net/a",
    "https://blog.csdn.net.evil.com/a",
    "https://127.0.0.1/a",
    "https://blog.csdn.net:8443/a",
    "https://u:p@blog.csdn.net/a",
  ])
    assert.equal(allowedRemote(url), false);
  assert.equal(
    allowedRemote("https://i-blog.csdnimg.cn/direct/a.png", "image"),
    true,
  );
});
test("CSDN HTML 转换保留日期、代码、表格和来源", () => {
  const { post, warnings } = extractCsdnHtml(
    html,
    "https://blog.csdn.net/author/article/details/12345",
  );
  assert.equal(post.date, "2023-02-06");
  assert.equal(post.title, "迁移测试");
  assert.ok(post.body.includes("```"));
  assert.ok(post.body.includes("const a = 1;"));
  assert.ok(post.body.includes("| 列 |"));
  assert.ok(!post.body.includes("alert"));
  assert.equal(warnings.length, 0);
});
test("访问受限的 CSDN 页面不会被当成正文导入", () => {
  assert.throws(
    () =>
      extractCsdnHtml(
        "<h1>请登录</h1>",
        "https://blog.csdn.net/a/article/details/12345",
      ),
    /正文/,
  );
});
test("新版 CSDN 保留原始日期和标签，并将公式图片转换为本地公式", () => {
  const page =
    '<meta property="bytedance:published_time" content="2024-01-02T08:00:00+08:00"><meta property="article:published_time" content="2025-06-07T08:00:00+08:00"><meta property="article:tag" content="机器学习,Python"><h1 id="articleContentId">公式笔记</h1><div id="content_views"><h3>第一节</h3><p>这是一段用于测试新版 CSDN 正文的内容。<img src="https://latex.csdn.net/eq?x_%7Bi%7D"></p></div>';
  const { post } = extractCsdnHtml(
    page,
    "https://blog.csdn.net/a/article/details/1234",
  );
  assert.equal(post.date, "2024-01-02");
  assert.deepEqual(post.tags, ["机器学习", "Python"]);
  assert.ok(post.body.includes("$x_{i}$"));
  assert.ok(post.body.startsWith("## 第一节"));
  assert.ok(!post.body.includes("latex.csdn.net"));
});
test("图片下载失败在报告中保留，不静默吞掉", async (t) => {
  const dir = await temporary(t);
  const result = await localizeImages(
    { ...sample, body: "![图](https://i-blog.csdnimg.cn/test.png)" },
    dir,
    async () => {
      throw new Error("timeout");
    },
  );
  assert.equal(result.images, 0);
  assert.match(result.warnings[0], /timeout/);
  assert.ok(result.post.body.includes("https://"));
});
test("图片写入内容目录时使用可构建的相对路径", async (t) => {
  const root = await temporary(t);
  await mkdir(join(root, ".local/assets"), { recursive: true });
  const file = "a".repeat(24) + ".png";
  await writeFile(join(root, ".local/assets", file), Buffer.from("image"));
  const result = await writePublicPost(root, {
    ...sample,
    body: `![图](/images/imported/${file})`,
  });
  const markdown = await readFile(join(root, result.file), "utf8");
  assert.ok(markdown.includes(`../../assets/imported/${file}`));
  assert.equal(
    await readFile(join(root, "src/assets/imported", file), "utf8"),
    "image",
  );
});
test("文章路径穿越会被拒绝", async (t) => {
  const root = await temporary(t);
  await assert.rejects(
    () => writePublicPost(root, sample, "../../escape"),
    /ID/,
  );
});
test("并发写入不会丢失已保存内容，每条记录各自递增版本", async (t) => {
  const dir = await temporary(t);
  const db = await openPlatform(dir);
  try {
    const saved = await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        db.saveDocument({ ...sample, title: "并发文章 " + i }),
      ),
    );
    assert.equal(db.list("document").length, 12);
    assert.equal(new Set(saved.map((r) => r.id)).size, 12);
    assert.ok(saved.every((r) => r.version === 1));
  } finally {
    db.close();
  }
});
test("内容版本哈希稳定且在正文变化后更新", () => {
  assert.equal(versionHash(sample), versionHash({ ...sample }));
  assert.notEqual(
    versionHash(sample),
    versionHash({ ...sample, body: sample.body + "修改" }),
  );
});
test("图片上传拒绝 SVG 和假图片，合法 PNG 使用内容哈希命名", async (t) => {
  const root = await temporary(t);
  await assert.rejects(
    () =>
      saveUploadedImage(
        root,
        Buffer.from('<svg onload="alert(1)"></svg>').toString("base64"),
      ),
    /不接受/,
  );
  const encoded =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jZ0kAAAAASUVORK5CYII=";
  const a = await saveUploadedImage(root, encoded),
    b = await saveUploadedImage(root, encoded);
  assert.equal(a.filename, b.filename);
  assert.match(a.path, /^\/images\/imported\/[a-f0-9]{24}\.png$/);
});
test("完整分发 ZIP 包含本地图片、正文与清单", async (t) => {
  const root = await temporary(t);
  const encoded =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jZ0kAAAAASUVORK5CYII=";
  const uploaded = await saveUploadedImage(
    join(root, ".local/assets"),
    encoded,
  );
  await makeDelivery(
    root,
    { id: "test-job", accountId: "account-one", platform: "csdn" },
    { ...sample, body: `![图片](${uploaded.path})` },
  );
  const zip = unzipSync(
    await readFile(join(root, ".local/deliveries/test-job/article.zip")),
  );
  assert.ok(zip["article.md"]);
  assert.ok(zip["article.html"]);
  assert.ok(zip["manifest.json"]);
  assert.ok(zip[`assets/${uploaded.filename}`]);
  assert.match(Buffer.from(zip["article.md"]).toString(), /assets\//);
});
test("人工发布记录拒绝错误平台与编辑器 URL", () => {
  assert.throws(
    () => validateRemoteLink("csdn", "https://evil.example/article/1"),
    /不匹配/,
  );
  assert.throws(
    () => validateRemoteLink("juejin", "https://juejin.cn/editor/drafts/new"),
    /编辑页面/,
  );
  assert.equal(
    validateRemoteLink("csdn", "https://blog.csdn.net/a/article/details/12345"),
    "https://blog.csdn.net/a/article/details/12345",
  );
});
test("扩展交付页面转义脚本数据并具有独立可访问入口", async (t) => {
  const root = await temporary(t);
  const server = await createHandoffServer(root);
  t.after(() => server.close());
  const url = server.create({
    ...sample,
    body: "## 安全正文\n\n<script>alert(1)</script>",
    title: "</script><script>alert(2)</script>",
  });
  const response = await fetch(url);
  assert.equal(response.status, 200);
  const page = await response.text();
  assert.ok(page.includes("\\u003c"));
  assert.ok(!page.includes("</script><script>alert(2)"));
  assert.ok(page.endsWith("</script></html>"));
  const script = page.slice(
    page.indexOf("<script>") + 8,
    page.lastIndexOf("</script>"),
  );
  new Function(script);
});
