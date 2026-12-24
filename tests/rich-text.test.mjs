import test from "node:test";
import assert from "node:assert/strict";
import {
  buildRichExport,
  htmlToPlainText,
  looksLikeHtml,
  normalizeTypography,
  richHtmlToMarkdown,
  richTextStats,
  sanitizeRichHtml,
} from "../apps/studio/src/lib/rich-text.mjs";
import {
  documentSchema,
  htmlToMarkdown,
} from "../packages/content/index.mjs";

test("随笔排版设置收敛默认值并限制在合法范围", () => {
  assert.deepEqual(normalizeTypography(undefined), {
    font: "sans",
    size: 16,
    lineHeight: 1.9,
    width: "normal",
  });
  assert.deepEqual(normalizeTypography({ font: "comic", size: 99, lineHeight: 0.2, width: "huge" }), {
    font: "sans",
    size: 30,
    lineHeight: 1.2,
    width: "normal",
  });
  assert.deepEqual(
    normalizeTypography({ font: "serif", size: 18, lineHeight: 2.1, width: "wide" }),
    { font: "serif", size: 18, lineHeight: 2.1, width: "wide" },
  );
});

test("富文本纯文本提取与统计忽略样式只数文字", () => {
  const html =
    '<p style="text-align:center"><b>第一段</b> 文字。</p><p>第二段 with <span style="font-size:18px">English</span> words.</p><ul><li>条目</li></ul>';
  const text = htmlToPlainText(html);
  assert.equal(text, "第一段 文字。\n第二段 with English words.\n条目");
  const stats = richTextStats(html);
  assert.equal(stats.paragraphs, 3);
  assert.equal(stats.lines, 3);
  assert.ok(stats.words > 10);
  assert.ok(stats.readingMinutes >= 1);
  assert.deepEqual(richTextStats("<p><br></p>"), {
    chars: 0,
    words: 0,
    lines: 0,
    paragraphs: 0,
    readingMinutes: 0,
  });
});

test("富文本清洗在无 DOM 环境也会移除脚本、事件与危险链接", () => {
  const dirty =
    '<p onclick="alert(1)">正文<script>alert(2)</script></p><a href="javascript:alert(3)">链接</a><img src="javascript:alert(4)">';
  const clean = sanitizeRichHtml(dirty);
  assert.ok(!/script/i.test(clean));
  assert.ok(!/onclick/i.test(clean));
  assert.ok(!/javascript:/i.test(clean));
  assert.ok(clean.includes("正文"));
});

test("随笔导出文档保留字体、字号、行距与页宽，并转义标题", () => {
  const doc = buildRichExport({
    title: "秋日 <随笔>",
    html: "<p>正文内容</p>",
    typography: { font: "serif", size: 18, lineHeight: 2.1, width: "wide" },
  });
  assert.match(doc, /^<!DOCTYPE html>/);
  assert.match(doc, /<meta charset="utf-8">/);
  assert.match(doc, /秋日 &lt;随笔&gt;/);
  assert.match(doc, /max-width: 960px/);
  assert.match(doc, /font-family: "Source Han Serif SC"/);
  assert.match(doc, /font-size: 18px/);
  assert.match(doc, /line-height: 2.1/);
  assert.match(doc, /<div class="rich-body"><p>正文内容<\/p><\/div>/);
});

test("随笔转回 Markdown 与公开站点转换保持标题、强调、列表与图片", () => {
  const html =
    '<h2>小标题</h2><p>带 <strong>加粗</strong> 与 <em>斜体</em> 的段落。</p><ul><li>第一项</li><li>第二项</li></ul><blockquote>引用的话</blockquote><p><img src="/api/v1/assets/a/file" alt="示意图"></p>';
  const markdown = richHtmlToMarkdown(html);
  assert.match(markdown, /^## 小标题/m);
  assert.match(markdown, /带 \*\*加粗\*\* 与 \*斜体\* 的段落。/);
  assert.match(markdown, /- 第一项/);
  assert.match(markdown, /> 引用的话/);
  assert.match(markdown, /!\[示意图\]\(\/api\/v1\/assets\/a\/file\)/);

  const published = htmlToMarkdown(
    '<h2>公开标题</h2><p style="text-align:center"><span style="font-family:SimSun;font-size:18px">正文 <b>强调</b></span></p><p></p><p><img src="/api/v1/assets/x/file" alt="图"></p>',
  );
  assert.match(published, /^## 公开标题/);
  assert.match(published, /正文 \*\*强调\*\*/);
  assert.match(published, /!\[图\]\(\/api\/v1\/assets\/x\/file\)/);
  assert.ok(!/font-family|text-align/.test(published), "本地排版样式不进入公开 Markdown");
});

test("文档契约接受富文本随笔与排版元数据，拒绝非法排版值", () => {
  const parsed = documentSchema.parse({
    title: "随笔",
    kind: "note",
    format: "html",
    body: "<p>正文</p>",
    metadata: {
      typography: { font: "kai", size: 18, lineHeight: 2.1, width: "wide" },
    },
  });
  assert.equal(parsed.format, "html");
  assert.equal(parsed.metadata.typography?.font, "kai");
  assert.equal(
    documentSchema.safeParse({
      title: "随笔",
      format: "html",
      metadata: { typography: { font: "comic-sans" } },
    }).success,
    false,
  );
  assert.equal(
    documentSchema.safeParse({
      title: "随笔",
      format: "html",
      metadata: { typography: { size: 99 } },
    }).success,
    false,
  );
  assert.equal(looksLikeHtml("<p>正文</p>"), true);
  assert.equal(looksLikeHtml("纯文字"), false);
});
