import { useEffect, useMemo, useState } from "react";
import { api, errorText } from "../api";
import MermaidPreview from "./MermaidPreview";

// 把后端渲染出的 HTML 拆成片段：mermaid 代码块交给 MermaidPreview 渲染，
// 其余保持后端输出。这样在普通文章里插入的 ```mermaid 也能直接看到图。
type Segment =
  | { type: "html"; value: string }
  | { type: "mermaid"; value: string };

function decode(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

function splitMermaid(html: string): Segment[] {
  const segments: Segment[] = [];
  const pattern =
    /<pre><code class="language-mermaid">([\s\S]*?)<\/code><\/pre>/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html))) {
    if (match.index > last) {
      segments.push({ type: "html", value: html.slice(last, match.index) });
    }
    segments.push({ type: "mermaid", value: decode(match[1]).trim() });
    last = pattern.lastIndex;
  }
  if (last < html.length) {
    segments.push({ type: "html", value: html.slice(last) });
  }
  return segments;
}

export default function MarkdownPreview({ body }: { body: string }) {
  const [html, setHtml] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      api<{ html: string }>("/v1/preview", "POST", { body })
        .then((r) => {
          if (active) {
            setHtml(r.html);
            setError("");
          }
        })
        .catch((e) => {
          if (active) setError(errorText(e));
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [body]);
  const segments = useMemo(() => splitMermaid(html), [html]);
  return (
    <div className="preview prose">
      {error ? (
        <p role="alert">预览不可用：{error}</p>
      ) : html ? (
        segments.map((segment, index) =>
          segment.type === "mermaid" ? (
            <MermaidPreview key={index} body={segment.value} />
          ) : (
            <div
              key={index}
              dangerouslySetInnerHTML={{ __html: segment.value }}
            />
          ),
        )
      ) : (
        <p className="muted">写下文字，预览会在这里展开。</p>
      )}
    </div>
  );
}
