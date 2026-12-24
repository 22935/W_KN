// Markdown 源码编辑变换：全部是纯函数，便于单元测试与复用。
// 约定：selection = { start, end }，为基于字符的偏移；返回 { text, selection }。
// 所有变换都保证输出仍是合法 Markdown：块级元素前后补空行，保留两个空格硬换行。

const LIST_LINE = /^([ \t]*)([-*+][ \t]+\[[ xX]\][ \t]+|[-*+][ \t]+|(\d+)[.)][ \t]+|>[ \t]?)(.*)$/;

const MARKERS = {
  task: /^[-*+][ \t]+\[[ xX]\][ \t]+/,
  heading: /^#{1,6}[ \t]+/,
  quote: /^>[ \t]?/,
  ol: /^\d+[.)][ \t]+/,
  ul: /^[-*+][ \t]+/,
};

function clamp(text, value) {
  return Math.max(0, Math.min(value, text.length));
}

export function normalizeSelection(text, selection) {
  const start = clamp(text, Math.min(selection.start, selection.end));
  const end = clamp(text, Math.max(selection.start, selection.end));
  return { start, end };
}

/** 把选区扩展到整行：返回首行起点与末行终点（不含换行）。 */
export function lineBounds(text, start, end) {
  const from = text.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
  const nextBreak = text.indexOf("\n", end);
  const to = nextBreak === -1 ? text.length : nextBreak;
  return { from, to };
}

function parseLine(line) {
  const indent = line.match(/^[ \t]*/)[0];
  const body = line.slice(indent.length);
  for (const kind of Object.keys(MARKERS)) {
    const match = body.match(MARKERS[kind]);
    if (match) {
      return {
        indent,
        kind,
        level: kind === "heading" ? match[0].trimEnd().length : 0,
        rest: body.slice(match[0].length),
      };
    }
  }
  return { indent, kind: null, level: 0, rest: body };
}

/**
 * 行内标记开关：**加粗**、*斜体*、~~删除线~~、`代码`。
 * 已包裹则去除，未包裹则包裹；空选区插入占位文字并选中它。
 */
export function toggleInline(text, selection, marker, placeholder = "文字") {
  const { start, end } = normalizeSelection(text, selection);
  const size = marker.length;
  const selected = text.slice(start, end);

  if (
    selected.length >= size * 2 &&
    selected.startsWith(marker) &&
    selected.endsWith(marker)
  ) {
    const inner = selected.slice(size, selected.length - size);
    return {
      text: text.slice(0, start) + inner + text.slice(end),
      selection: { start, end: start + inner.length },
    };
  }
  if (
    text.slice(Math.max(0, start - size), start) === marker &&
    text.slice(end, end + size) === marker
  ) {
    const from = start - size;
    return {
      text: text.slice(0, from) + selected + text.slice(end + size),
      selection: { start: from, end: from + selected.length },
    };
  }

  const body = selected || placeholder;
  const insert = marker + body + marker;
  return {
    text: text.slice(0, start) + insert + text.slice(end),
    selection: { start: start + size, end: start + size + body.length },
  };
}

/**
 * 行级标记开关：标题、引用、无序/有序/任务列表。
 * 选区内每一行都已带同种标记时整体去除，否则统一套用（会替换旧标记）。
 */
export function toggleLinePrefix(text, selection, kind, level = 1) {
  const { start, end } = normalizeSelection(text, selection);
  const { from, to } = lineBounds(text, start, end);
  const parsed = text
    .slice(from, to)
    .split("\n")
    .map(parseLine);
  const meaningful = parsed.filter((line) => line.kind !== null || line.rest.trim() !== "");
  const active =
    meaningful.length > 0 &&
    meaningful.every(
      (line) => line.kind === kind && (kind !== "heading" || line.level === level),
    );

  const next = parsed
    .map((line, index) => {
      if (active) return line.indent + line.rest;
      const rest = line.rest;
      if (kind === "heading") return line.indent + "#".repeat(level) + " " + rest;
      if (kind === "quote") return line.indent + "> " + rest;
      if (kind === "ul") return line.indent + "- " + rest;
      if (kind === "task") return line.indent + "- [ ] " + rest;
      if (kind === "ol") return line.indent + `${index + 1}. ` + rest;
      return line.indent + rest;
    })
    .join("\n");

  return {
    text: text.slice(0, from) + next + text.slice(to),
    selection: { start: from, end: from + next.length },
  };
}

/** 插入块级内容，并保证与上下文之间各留一个空行。caret 为块内光标偏移。 */
export function insertBlock(text, selection, block, caret = block.length) {
  const { start, end } = normalizeSelection(text, selection);
  const before = text.slice(0, start);
  const after = text.slice(end);
  const lead =
    before === ""
      ? ""
      : before.endsWith("\n\n")
        ? ""
        : before.endsWith("\n")
          ? "\n"
          : "\n\n";
  const tail =
    after === ""
      ? "\n"
      : after.startsWith("\n\n")
        ? ""
        : after.startsWith("\n")
          ? "\n"
          : "\n\n";
  const next = before + lead + block + tail + after;
  const at = before.length + lead.length + Math.max(0, Math.min(caret, block.length));
  return { text: next, selection: { start: at, end: at } };
}

/** 插入链接：选区作为链接文字，光标落在地址上方便直接改写。 */
export function insertLink(text, selection, label = "链接文字", url = "https://") {
  const { start, end } = normalizeSelection(text, selection);
  const body = text.slice(start, end) || label;
  const insert = `[${body}](${url})`;
  const next = text.slice(0, start) + insert + text.slice(end);
  const urlStart = start + body.length + 3;
  return {
    text: next,
    selection: { start: urlStart, end: urlStart + url.length },
  };
}

/** 插入图片：与链接同理，占位地址可替换为资源地址。 */
export function insertImage(text, selection, alt = "图片说明", url = "/api/v1/assets/") {
  const { start, end } = normalizeSelection(text, selection);
  const body = text.slice(start, end) || alt;
  const insert = `![${body}](${url})`;
  const next = text.slice(0, start) + insert + text.slice(end);
  const urlStart = start + body.length + 4;
  return {
    text: next,
    selection: { start: urlStart, end: urlStart + url.length },
  };
}

/**
 * 回车续写列表：行尾回车时复制当前列表标记（有序列表自增、任务列表重置勾选）。
 * 空列表项回车则退出列表。handled 为 false 时交回浏览器默认行为。
 */
export function continueList(text, selection) {
  const { start, end } = normalizeSelection(text, selection);
  const idle = { handled: false, text, selection: { start, end } };
  if (start !== end) return idle;
  const { from, to } = lineBounds(text, start, start);
  if (start !== to) return idle;

  const line = text.slice(from, to);
  const match = line.match(LIST_LINE);
  if (!match) return idle;
  const [, indent, marker, number, rest] = match;

  if (rest.trim() === "") {
    const next = text.slice(0, from) + indent + text.slice(to);
    const at = from + indent.length;
    return { handled: true, text: next, selection: { start: at, end: at } };
  }

  let nextMarker = marker;
  if (number) nextMarker = marker.replace(number, String(Number(number) + 1));
  else if (/^\[[ xX]\]/.test(marker.replace(/^[-*+][ \t]+/, "")))
    nextMarker = marker.replace(/\[[ xX]\]/, "[ ]");

  const insert = "\n" + indent + nextMarker;
  const next = text.slice(0, start) + insert + text.slice(start);
  const at = start + insert.length;
  return { handled: true, text: next, selection: { start: at, end: at } };
}

/** Tab / Shift+Tab：整行缩进或反缩进两个空格。 */
export function indentLines(text, selection, direction) {
  const { start, end } = normalizeSelection(text, selection);
  const { from, to } = lineBounds(text, start, end);
  const next = text
    .slice(from, to)
    .split("\n")
    .map((line) => {
      if (direction > 0) return "  " + line;
      if (line.startsWith("  ")) return line.slice(2);
      if (line.startsWith("\t") || line.startsWith(" ")) return line.slice(1);
      return line;
    })
    .join("\n");
  return {
    text: text.slice(0, from) + next + text.slice(to),
    selection: { start: from, end: from + next.length },
  };
}

/** 光标偏移换算成行列（均从 1 开始）。 */
export function cursorPosition(text, offset) {
  const at = clamp(text, offset);
  const before = text.slice(0, at);
  const line = before.split("\n").length;
  const column = at - (before.lastIndexOf("\n") + 1) + 1;
  return { line, column };
}

/**
 * 整理 Markdown 格式：统一换行、补齐标题空格、标题与代码块前补空行、
 * 折叠多余空行、清理行尾空白（保留恰好两个空格的硬换行）、保证结尾单个换行。
 * 围栏代码块内部原样保留。
 */
export function formatMarkdown(source) {
  const text = source.replace(/\r\n?/g, "\n");
  if (text.trim() === "") return "";

  const lines = text.split("\n");
  const out = [];
  let fence = null;

  const isHeading = (line) => /^[ \t]*#{1,6}([ \t]+\S|[ \t]*$)/.test(line);
  const ensureBlankBefore = () => {
    if (out.length && out[out.length - 1].trim() !== "") out.push("");
  };
  // 标题与其后的正文之间同样需要空行，避免被解析成标题续行。
  const ensureBlankAfterHeading = () => {
    if (out.length && isHeading(out[out.length - 1])) out.push("");
  };

  for (const raw of lines) {
    const trimmed = raw.trim();
    const fenceMatch = trimmed.match(/^(```|~~~)/);

    if (fence) {
      if (fenceMatch && trimmed.startsWith(fence)) fence = null;
      out.push(raw);
      continue;
    }
    if (fenceMatch) {
      fence = fenceMatch[1];
      ensureBlankBefore();
      ensureBlankAfterHeading();
      out.push(raw.replace(/[ \t]+$/, ""));
      continue;
    }

    let line = raw.replace(/^([ \t]*)(#{1,6})([^\s#])/, "$1$2 $3");
    line = line.replace(/[ \t]+$/, (spaces) => (spaces === "  " ? spaces : ""));
    if (isHeading(line)) {
      ensureBlankBefore();
      ensureBlankAfterHeading();
    } else if (line.trim() !== "") {
      ensureBlankAfterHeading();
    }
    out.push(line);
  }

  const collapsed = [];
  for (const line of out) {
    if (line.trim() === "" && collapsed.length && collapsed[collapsed.length - 1].trim() === "")
      continue;
    collapsed.push(line);
  }
  while (collapsed.length && collapsed[0].trim() === "") collapsed.shift();
  while (collapsed.length && collapsed[collapsed.length - 1].trim() === "") collapsed.pop();

  return collapsed.join("\n") + "\n";
}

/** 整理格式并把原选区夹到新长度内。 */
export function formatDocument(text, selection) {
  const next = formatMarkdown(text);
  const { start, end } = normalizeSelection(text, selection);
  return {
    text: next,
    selection: {
      start: Math.min(start, next.length),
      end: Math.min(end, next.length),
    },
  };
}

/** 文档统计：中文按字、英文按词计数，用于状态栏与阅读时长估算。 */
export function documentStats(source) {
  const text = source.replace(/\r\n?/g, "\n");
  const cjkMatches = text.match(/[\u3400-\u9FFF\uF900-\uFAFF\u3000-\u303F\uFF00-\uFFEF]/g) || [];
  const latinMatches =
    text
      .replace(/[\u3400-\u9FFF\uF900-\uFAFF\u3000-\u303F\uFF00-\uFFEF]/g, " ")
      .match(/[A-Za-z0-9_'-]+/g) || [];
  const words = cjkMatches.length + latinMatches.length;
  return {
    chars: text.replace(/\n/g, "").length,
    words,
    lines: text === "" ? 0 : text.split("\n").length,
    paragraphs: text.split(/\n[ \t]*\n/).filter((block) => block.trim() !== "").length,
    readingMinutes: words === 0 ? 0 : Math.max(1, Math.round(words / 300)),
  };
}

/** 提取标题大纲（忽略围栏代码块内的 # 行）。 */
export function outline(source) {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const items = [];
  let fence = null;
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    const fenceMatch = trimmed.match(/^(```|~~~)/);
    if (fence) {
      if (fenceMatch && trimmed.startsWith(fence)) fence = null;
      return;
    }
    if (fenceMatch) {
      fence = fenceMatch[1];
      return;
    }
    const match = line.match(/^[ \t]*(#{1,6})[ \t]+(.*)$/);
    if (match) {
      items.push({
        level: match[1].length,
        text: match[2].replace(/[ \t]*#+\s*$/, "").trim(),
        line: index + 1,
      });
    }
  });
  return items;
}
