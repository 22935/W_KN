import { useMemo } from "react";
import katex from "katex";

// LaTeX 源码 → 排版预览（前端实现，不做真实编译）。
// 覆盖常见结构：章节、摘要、列表、强调、行内/块级公式；未识别的宏按原样显示，
// 让作者能看到哪些命令尚未被预览支持，而不是静默丢弃。

type Block =
  | { type: "heading"; level: number; text: string }
  | { type: "paragraph"; text: string }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "display"; tex: string }
  | { type: "rule" };

const SECTION_LEVEL: Record<string, number> = {
  chapter: 1,
  section: 1,
  subsection: 2,
  subsubsection: 3,
  paragraph: 4,
};

const TEXT_MACROS: [RegExp, string][] = [
  [/\\textbf\{([^{}]*)\}/g, "**$1**"],
  [/\\textit\{([^{}]*)\}/g, "*$1*"],
  [/\\emph\{([^{}]*)\}/g, "*$1*"],
  [/\\texttt\{([^{}]*)\}/g, "`$1`"],
];

function renderMath(tex: string, displayMode: boolean): string | null {
  try {
    return katex.renderToString(tex, {
      displayMode,
      throwOnError: true,
      trust: false,
      maxExpand: 1000,
    });
  } catch {
    return null;
  }
}

// 把一段文本切成「纯文本 / 行内公式」片段，公式交给 KaTeX。
function inlinePieces(text: string): { math: boolean; value: string }[] {
  const pieces: { math: boolean; value: string }[] = [];
  const pattern = /\$([^$]+)\$|\\\(([\s\S]*?)\\\)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) {
    if (match.index > last) {
      pieces.push({ math: false, value: text.slice(last, match.index) });
    }
    pieces.push({ math: true, value: match[1] ?? match[2] ?? "" });
    last = pattern.lastIndex;
  }
  if (last < text.length) pieces.push({ math: false, value: text.slice(last) });
  return pieces;
}

function parse(source: string): Block[] {
  const blocks: Block[] = [];
  // 归一化换行，保留段落边界。
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let display: string[] | null = null;

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push({ type: "paragraph", text: paragraph.join(" ") });
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list) {
      blocks.push({ type: "list", ordered: list.ordered, items: list.items });
      list = null;
    }
  };

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i];
    const line = raw.trim();

    // 块级公式：\[ ... \]、$$ ... $$、\begin{equation} ... \end{equation}
    if (display !== null) {
      const closers = ["\\]", "$$", "\\end{equation}", "\\end{align}", "\\end{align*}"];
      const closer = closers.find((item) => line.includes(item));
      if (closer) {
        const before = line.slice(0, line.indexOf(closer));
        if (before.trim()) display.push(before);
        blocks.push({ type: "display", tex: display.join("\n") });
        display = null;
      } else {
        display.push(raw);
      }
      continue;
    }
    const displayOpen = /^\\\[/.test(line)
      ? "\\["
      : /^\$\$/.test(line)
        ? "$$"
        : /^\\begin\{(equation|align|align\*)\}/.test(line)
          ? "\\begin{equation}"
          : null;
    if (displayOpen) {
      flushParagraph();
      flushList();
      const after = line.slice(displayOpen.length);
      const closers = ["\\]", "$$", "\\end{equation}", "\\end{align}", "\\end{align*}"];
      const closer = closers.find((item) => after.includes(item));
      if (closer) {
        // 单行块级公式
        const inner = after.slice(0, after.indexOf(closer));
        if (inner.trim()) blocks.push({ type: "display", tex: inner });
      } else {
        display = after.trim() ? [after] : [];
      }
      continue;
    }

    if (!line) {
      flushParagraph();
      flushList();
      continue;
    }
    if (/^\\(hline|rule)\b/.test(line)) {
      flushParagraph();
      flushList();
      blocks.push({ type: "rule" });
      continue;
    }
    // 注释与文档结构命令：预览中忽略。
    if (line.startsWith("%")) continue;
    if (/^\\(documentclass|usepackage|begin\{document\}|end\{document\}|maketitle)\b/.test(line)) {
      continue;
    }

    const heading = line.match(
      /^\\(chapter|section|subsection|subsubsection|paragraph)\*?\{([\s\S]*)\}$/,
    );
    if (heading) {
      flushParagraph();
      flushList();
      blocks.push({
        type: "heading",
        level: SECTION_LEVEL[heading[1]] ?? 2,
        text: heading[2],
      });
      continue;
    }
    if (/^\\(title|author|date)\{/.test(line)) {
      flushParagraph();
      flushList();
      const inner = line.replace(/^\\(title|author|date)\{/, "").replace(/\}$/, "");
      blocks.push({ type: "heading", level: 1, text: inner });
      continue;
    }

    const item = line.match(/^\\(item|itemize|enumerate)/);
    if (item || /^\d+\.\s/.test(line)) {
      flushParagraph();
      const ordered = /^\\enumerate/.test(line) || /^\d+\.\s/.test(line);
      if (!list) list = { ordered, items: [] };
      const content = line
        .replace(/^\\item\s*/, "")
        .replace(/^\\itemize|^\\enumerate/, "")
        .replace(/^\d+\.\s*/, "")
        .trim();
      if (content) list.items.push(content);
      continue;
    }
    if (/^\\(begin|end)\{(itemize|enumerate)\}/.test(line)) {
      flushParagraph();
      if (/^\\end/.test(line)) flushList();
      continue;
    }

    flushList();
    paragraph.push(line);
  }
  flushParagraph();
  flushList();
  if (display && display.length) blocks.push({ type: "display", tex: display.join("\n") });
  return blocks;
}

function InlineText({ text }: { text: string }) {
  let content = text;
  for (const [pattern, replacement] of TEXT_MACROS) {
    content = content.replace(pattern, replacement);
  }
  const pieces = useMemo(() => inlinePieces(content), [content]);
  return (
    <>
      {pieces.map((piece, index) => {
        if (!piece.math) {
          // 去掉简单的强调标记，保留纯文本观感。
          const plain = piece.value
            .replace(/\*\*([^*]+)\*\*/g, "$1")
            .replace(/\*([^*]+)\*/g, "$1")
            .replace(/`([^`]+)`/g, "$1");
          return <span key={index}>{plain}</span>;
        }
        const html = renderMath(piece.value, false);
        return html ? (
          <span key={index} dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          <code key={index} className="latex-unsupported">
            ${piece.value}$
          </code>
        );
      })}
    </>
  );
}

export default function LatexPreview({ source }: { source: string }) {
  const blocks = useMemo(() => parse(source), [source]);
  if (!source.trim()) {
    return (
      <div className="preview prose latex-preview">
        <p className="muted">写下 LaTeX 源码，排版预览会在这里展开。</p>
      </div>
    );
  }
  return (
    <div className="preview prose latex-preview">
      {blocks.map((block, index) => {
        if (block.type === "heading") {
          const Tag = (`h${Math.min(block.level + 1, 5)}` as unknown) as "h2";
          return (
            <Tag key={index}>
              <InlineText text={block.text} />
            </Tag>
          );
        }
        if (block.type === "rule") return <hr key={index} />;
        if (block.type === "display") {
          const html = renderMath(block.tex, true);
          return html ? (
            <div key={index} dangerouslySetInnerHTML={{ __html: html }} />
          ) : (
            <pre key={index} className="latex-unsupported">
              {block.tex}
            </pre>
          );
        }
        if (block.type === "list") {
          const List = block.ordered ? "ol" : "ul";
          return (
            <List key={index}>
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex}>
                  <InlineText text={item} />
                </li>
              ))}
            </List>
          );
        }
        return (
          <p key={index}>
            <InlineText text={block.text} />
          </p>
        );
      })}
    </div>
  );
}
