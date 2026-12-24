// 随笔富文本的纯函数：排版预设、HTML 清洗、纯文本统计与独立导出文档。
// 除 sanitizeRichHtml 在浏览器使用 DOMParser 外，其余函数都不依赖 DOM，可在 Node 中单测。

export const RICH_FONTS = {
  sans: {
    label: "思源黑体",
    css: '"Source Han Sans SC","Noto Sans SC","PingFang SC","Microsoft YaHei",system-ui,sans-serif',
  },
  serif: {
    label: "宋体",
    css: '"Source Han Serif SC","Noto Serif SC","Songti SC","SimSun",serif',
  },
  kai: {
    label: "楷体",
    css: '"Kaiti SC","KaiTi","STKaiti","楷体",serif',
  },
  mono: {
    label: "等宽",
    css: '"JetBrains Mono","Cascadia Code","Consolas","Noto Sans Mono",monospace',
  },
};

export const RICH_SIZES = [14, 15, 16, 17, 18, 20, 22, 24];
export const TYPOGRAPHY_LINE_HEIGHTS = [1.6, 1.75, 1.9, 2.1, 2.3];
export const TYPOGRAPHY_WIDTHS = { normal: "760px", wide: "960px" };
export const DEFAULT_TYPOGRAPHY = {
  font: "sans",
  size: 16,
  lineHeight: 1.9,
  width: "normal",
};

/** 把任意来源的排版设置收敛到合法范围，旧文档缺少字段时回落到默认排版。 */
export function normalizeTypography(input) {
  const value = input && typeof input === "object" ? input : {};
  const font = Object.hasOwn(RICH_FONTS, value.font)
    ? value.font
    : DEFAULT_TYPOGRAPHY.font;
  const size = Number.isFinite(value.size)
    ? Math.min(30, Math.max(12, Math.round(value.size)))
    : DEFAULT_TYPOGRAPHY.size;
  const lineHeight = Number.isFinite(value.lineHeight)
    ? Math.min(2.8, Math.max(1.2, Math.round(value.lineHeight * 100) / 100))
    : DEFAULT_TYPOGRAPHY.lineHeight;
  const width =
    value.width === "wide" || value.width === "normal"
      ? value.width
      : DEFAULT_TYPOGRAPHY.width;
  return { font, size, lineHeight, width };
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function decodeEntities(text) {
  return text
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&amp;/gi, "&");
}

/** 提取富文本的纯文本：块级闭合与换行转成换行符，便于统计与检索。 */
export function htmlToPlainText(html) {
  const source = String(html ?? "");
  if (!source.trim()) return "";
  const text = decodeEntities(
    source
      .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|h[1-6]|blockquote|li|pre|tr|table|ul|ol|figure)>/gi, "\n")
      .replace(/<(hr)\b[^>]*\/?>/gi, "\n")
      .replace(/<\/(td|th)>/gi, "\t")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/\u00a0/g, " ")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n");
  return text.replace(/\n{2,}/g, "\n").trim();
}

const CJK_PATTERN = /[\u3400-\u9FFF\uF900-\uFAFF\u3000-\u303F\uFF00-\uFFEF]/g;

export function richTextStats(html) {
  const text = htmlToPlainText(html);
  if (!text) {
    return { chars: 0, words: 0, lines: 0, paragraphs: 0, readingMinutes: 0 };
  }
  const cjk = text.match(CJK_PATTERN) || [];
  const latin =
    text.replace(CJK_PATTERN, " ").match(/[A-Za-z0-9_'-]+/g) || [];
  const words = cjk.length + latin.length;
  const lines = text.split("\n");
  return {
    chars: text.replace(/\s/g, "").length,
    words,
    lines: lines.length,
    paragraphs: lines.filter((line) => line.trim() !== "").length,
    readingMinutes: words === 0 ? 0 : Math.max(1, Math.round(words / 300)),
  };
}

export function looksLikeHtml(value) {
  return /<\/?[a-z][a-z0-9]*(\s[^>]*)?>/i.test(String(value || ""));
}

function inlineMarkdown(inner) {
  return decodeEntities(
    inner
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/?(b|strong)[^>]*>/gi, "**")
      .replace(/<\/?(i|em)[^>]*>/gi, "*")
      .replace(/<\/?(s|strike|del)[^>]*>/gi, "~~")
      .replace(/<[^>]+>/g, ""),
  ).trim();
}

/** 随笔切换为技术博客时，把富文本转回紧凑 Markdown，避免把 HTML 混进源码编辑。 */
export function richHtmlToMarkdown(html) {
  const source = String(html || "").trim();
  if (!source) return "";
  let text = source
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<h([1-3])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, level, inner) =>
      `\n\n${"#".repeat(Number(level))} ${inlineMarkdown(inner)}\n\n`,
    )
    .replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, inner) => {
      const body = inlineMarkdown(inner)
        .split("\n")
        .map((line) => `> ${line}`)
        .join("\n");
      return `\n\n${body}\n\n`;
    })
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, inner) => `- ${inlineMarkdown(inner)}\n`)
    .replace(/<hr\s*\/?>/gi, "\n\n---\n\n")
    .replace(/<img\b[^>]*>/gi, (tag) => {
      const src = /\bsrc="([^"]*)"/i.exec(tag)?.[1] || "";
      const alt = /\balt="([^"]*)"/i.exec(tag)?.[1] || "";
      return src ? `\n\n![${alt}](${src})\n\n` : "";
    })
    .replace(/<\/?(b|strong)[^>]*>/gi, "**")
    .replace(/<\/?(i|em)[^>]*>/gi, "*")
    .replace(/<\/?(s|strike|del)[^>]*>/gi, "~~")
    .replace(/<\/(p|div|ul|ol)>/gi, "\n\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  text = decodeEntities(text)
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return text ? text + "\n" : "";
}

const DROP_TAGS = new Set([
  "SCRIPT",
  "STYLE",
  "IFRAME",
  "OBJECT",
  "EMBED",
  "LINK",
  "META",
  "BASE",
  "FORM",
  "INPUT",
  "TEXTAREA",
  "SELECT",
  "BUTTON",
  "TEMPLATE",
  "NOSCRIPT",
  "SVG",
  "MATH",
]);
const ALLOWED_TAGS = new Set([
  "P",
  "DIV",
  "BR",
  "H1",
  "H2",
  "H3",
  "H4",
  "STRONG",
  "B",
  "EM",
  "I",
  "U",
  "S",
  "STRIKE",
  "DEL",
  "BLOCKQUOTE",
  "PRE",
  "CODE",
  "UL",
  "OL",
  "LI",
  "A",
  "IMG",
  "HR",
  "SPAN",
  "FONT",
  "SUB",
  "SUP",
  "MARK",
  "FIGURE",
  "FIGCAPTION",
]);
const ALLOWED_ATTRS = {
  A: new Set(["href", "title", "target", "rel"]),
  IMG: new Set(["src", "alt", "title", "width", "height"]),
  CODE: new Set(["class"]),
  PRE: new Set(["class"]),
  OL: new Set(["start"]),
};
const ALLOWED_STYLES = new Set([
  "font-family",
  "font-size",
  "line-height",
  "color",
  "background-color",
  "text-align",
  "font-weight",
  "font-style",
  "text-decoration",
  "text-decoration-line",
  "letter-spacing",
]);

function safeUrl(value, { image = false } = {}) {
  const url = String(value || "").trim();
  if (!url) return "";
  if (/^(https?:|mailto:)/i.test(url)) return url;
  if (image && /^data:image\/(png|jpe?g|gif|webp);/i.test(url)) return url;
  if (/^(\/(?!\/)|#)/.test(url)) return url;
  return "";
}

function cleanStyle(element) {
  const style = element.getAttribute("style");
  if (!style) return;
  const kept = [];
  for (const declaration of style.split(";")) {
    const index = declaration.indexOf(":");
    if (index === -1) continue;
    const property = declaration.slice(0, index).trim().toLowerCase();
    const value = declaration.slice(index + 1).trim();
    if (!ALLOWED_STYLES.has(property) || !value) continue;
    if (/url\s*\(|expression\s*\(|javascript:/i.test(value)) continue;
    kept.push(`${property}: ${value}`);
  }
  if (kept.length) element.setAttribute("style", kept.join("; "));
  else element.removeAttribute("style");
}

function cleanElement(element) {
  for (const child of [...element.children]) {
    const tag = child.tagName;
    if (DROP_TAGS.has(tag)) {
      child.remove();
      continue;
    }
    cleanElement(child);
    if (!ALLOWED_TAGS.has(tag)) {
      child.replaceWith(...child.childNodes);
      continue;
    }
    const allowed = ALLOWED_ATTRS[tag] || new Set();
    for (const attr of [...child.attributes]) {
      const name = attr.name.toLowerCase();
      if (name === "style") {
        cleanStyle(child);
        continue;
      }
      if (!allowed.has(name)) {
        child.removeAttribute(attr.name);
        continue;
      }
      if (name === "href" || name === "src") {
        const url = safeUrl(attr.value, { image: tag === "IMG" });
        if (url) child.setAttribute(name, url);
        else child.removeAttribute(name);
      } else if (name === "class") {
        const classes = attr.value
          .split(/\s+/)
          .filter((item) => /^language-[\w-]+$/.test(item));
        if (classes.length) child.setAttribute("class", classes.join(" "));
        else child.removeAttribute("class");
      }
    }
    if (tag === "A") {
      child.setAttribute("target", "_blank");
      child.setAttribute("rel", "noopener noreferrer");
    }
  }
}

function fallbackSanitize(source) {
  return source
    .replace(
      /<(script|style|iframe|object|embed|template|noscript)[^>]*>[\s\S]*?<\/\1>/gi,
      "",
    )
    .replace(/<\/?(script|style|iframe|object|embed|template|noscript)[^>]*>/gi, "")
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src)\s*=\s*(["']?)\s*(?:javascript|vbscript|data:text\/html):[^"'\s>]*\2/gi, "");
}

/** 清洗随笔 HTML：只保留排版相关标签、白名单样式与安全链接。 */
export function sanitizeRichHtml(html) {
  const source = String(html ?? "");
  if (!source.trim()) return "";
  if (typeof DOMParser === "undefined") return fallbackSanitize(source);
  const doc = new DOMParser().parseFromString(
    `<!doctype html><html><body>${source}</body></html>`,
    "text/html",
  );
  cleanElement(doc.body);
  return doc.body.innerHTML;
}

/** 生成可独立打开与打印的随笔导出文档，完整保留字体、字号、行距与页宽。 */
export function buildRichExport({ title, html, typography }) {
  const t = normalizeTypography(typography);
  const font = RICH_FONTS[t.font];
  const width = TYPOGRAPHY_WIDTHS[t.width];
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  body { margin: 0; padding: 48px 20px 80px; background: #f2f4f6; color: #2e333b; -webkit-font-smoothing: antialiased; }
  .page { box-sizing: border-box; max-width: ${width}; margin: 0 auto; padding: 64px 72px; background: #fff; border-radius: 10px; box-shadow: 0 24px 60px -36px rgba(24, 38, 46, .32), 0 1px 3px rgba(24, 38, 46, .06); }
  .doc-title { margin: 0 0 12px; font: 700 30px/1.35 ${font.css}; letter-spacing: -.01em; }
  .doc-meta { margin: 0 0 36px; padding-bottom: 20px; border-bottom: 1px solid #e8ebef; color: #8a919e; font: 13px/1.6 ${font.css}; }
  .rich-body { font-family: ${font.css}; font-size: ${t.size}px; line-height: ${t.lineHeight}; letter-spacing: .01em; word-break: break-word; }
  .rich-body > :first-child { margin-top: 0; }
  .rich-body > :last-child { margin-bottom: 0; }
  .rich-body p { margin: 0 0 .9em; }
  .rich-body h1 { margin: 1.4em 0 .6em; font-size: 1.7em; line-height: 1.35; }
  .rich-body h2 { margin: 1.35em 0 .55em; font-size: 1.4em; line-height: 1.4; }
  .rich-body h3 { margin: 1.3em 0 .5em; font-size: 1.2em; line-height: 1.45; }
  .rich-body blockquote { margin: 1.1em 0; padding: 4px 0 4px 16px; border-left: 3px solid #d9dee5; color: #5c6673; }
  .rich-body ul, .rich-body ol { margin: 0 0 .9em; padding-left: 1.5em; }
  .rich-body li { margin: .25em 0; }
  .rich-body a { color: #ca0c29; }
  .rich-body img { max-width: 100%; height: auto; border-radius: 6px; }
  .rich-body hr { margin: 1.8em 0; border: 0; border-top: 1px solid #e5e9ee; }
  .rich-body pre { padding: 14px 16px; border-radius: 8px; background: #f6f8fa; overflow-x: auto; font-size: .92em; line-height: 1.7; }
  .rich-body code { font-family: ${RICH_FONTS.mono.css}; font-size: .92em; }
  @media print { body { padding: 0; background: #fff; } .page { box-shadow: none; padding: 0; max-width: none; } }
</style>
</head>
<body>
<article class="page">
<h1 class="doc-title">${escapeHtml(title)}</h1>
<p class="doc-meta">随笔 · ${font.label} · ${t.size}px · 行距 ${t.lineHeight}</p>
<div class="rich-body">${html || ""}</div>
</article>
</body>
</html>
`;
}
