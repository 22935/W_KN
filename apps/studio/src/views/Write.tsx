import { BookOpen, FilePenLine, FileText, ArrowRight } from "lucide-react";
import type { ContentDocument, ViewProps } from "../types";
import { Header, Empty } from "../components/Shared";
import { relativeDate } from "../lib/workspace.mjs";

// 编辑区的三类文章：复用现有 kind，用 format 区分正文格式。
// 随笔 = note，技术博客 = article，学术论文 = paper + latex（自写稿件）。
const writeKinds = [
  {
    key: "note",
    kind: "note",
    format: "markdown",
    title: "随笔",
    text: "随手记录想法，慢慢整理成篇",
    icon: FileText,
  },
  {
    key: "article",
    kind: "article",
    format: "markdown",
    title: "技术博客",
    text: "把一个技术问题讲清楚",
    icon: FilePenLine,
  },
  {
    key: "paper",
    kind: "paper",
    format: "latex",
    title: "学术论文",
    text: "LaTeX 源码写作，实时预览排版",
    icon: BookOpen,
  },
] as const;

export default function WriteView({
  state,
  open,
  onNew,
}: ViewProps & {
  onNew: (kind: string, body?: string, format?: string) => void;
}) {
  const drafts = state.documents
    .filter((doc) => doc.status !== "archived")
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 12);

  return (
    <>
      <Header title="编辑区" />
      <section className="write-kinds" aria-label="新建文章">
        {writeKinds.map(({ key, kind, format, title, text, icon: Icon }) => (
          <button
            key={key}
            className={"write-kind-card kind-" + kind}
            onClick={() => onNew(kind, undefined, format)}
          >
            <span className="write-kind-icon">
              <Icon size={24} strokeWidth={1.5} />
            </span>
            <span className="write-kind-body">
              <strong>{title}</strong>
              <small>{text}</small>
            </span>
            <ArrowRight size={16} />
          </button>
        ))}
      </section>

      <section className="write-drafts" aria-labelledby="write-drafts-title">
        <h2 id="write-drafts-title">继续写作</h2>
        {drafts.length ? (
          <div className="library-list">
            {drafts.map((doc: ContentDocument) => (
              <button
                className="library-list-row write-draft-row"
                key={doc.id}
                onClick={() => open(doc)}
              >
                <span className="library-title-cell">
                  <span className={"list-file-icon kind-" + doc.kind}>
                    <FileText size={21} strokeWidth={1.5} />
                  </span>
                  <span>
                    <strong>{doc.title}</strong>
                    {doc.description && <small>{doc.description}</small>}
                  </span>
                </span>
                <time dateTime={doc.updatedAt}>
                  {relativeDate(doc.updatedAt)}
                </time>
                <ArrowRight className="library-row-arrow" size={16} />
              </button>
            ))}
          </div>
        ) : (
          <Empty
            title="还没有草稿"
            text="从上面选择一类文章开始写作。"
          />
        )}
      </section>
    </>
  );
}
