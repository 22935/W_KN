import { useState } from "react";
import {
  ArrowRight,
  BookOpen,
  FileText,
  Lightbulb,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import type { ReadingNote } from "../lib/paper-reader.mjs";
import { relativeDate } from "../lib/workspace.mjs";
import MarkdownPreview from "../components/MarkdownPreview";

export default function ReaderNotes({
  notes,
  overview,
  busy,
  onAdd,
  onEdit,
  onDelete,
  onLocate,
  onLayers,
  onPrompt,
}: {
  notes: ReadingNote[];
  overview: string;
  busy: boolean;
  onAdd: () => void;
  onEdit: (note: ReadingNote) => void;
  onDelete: (note: ReadingNote) => void;
  onLocate: (note: ReadingNote) => void;
  onLayers: () => void;
  onPrompt: () => void;
}) {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(8);
  const [expanded, setExpanded] = useState(true);
  const filtered = notes.filter((note) =>
    (note.title + note.content + note.tags.join(" "))
      .toLocaleLowerCase()
      .includes(query.toLocaleLowerCase()),
  );
  return (
    <div className="reader-notes-content">
      <section className="paper-summary-card">
        <div>
          <Lightbulb size={20} strokeWidth={1.5} />
          <strong>阅读概览</strong>
          <span>手动整理</span>
          <button
            aria-label={expanded ? "收起阅读概览" : "展开阅读概览"}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? "收起" : "展开"}
          </button>
        </div>
        {expanded && (
          <>
            <div className="paper-summary-body">
              {overview.trim() ? (
                <MarkdownPreview body={overview} />
              ) : (
                <p>
                  先记录研究问题、核心方法与结论。这里不会自动生成摘要或向模型发送原文。
                </p>
              )}
            </div>
            <div className="paper-summary-actions">
              <button onClick={onLayers}>
                <Pencil size={12} />
                编辑概览
              </button>
              <button onClick={onPrompt}>
                准备摘要提示
                <ArrowRight size={12} />
              </button>
            </div>
          </>
        )}
      </section>
      <div className="reader-notes-heading">
        <h2>
          我的笔记 <span>{notes.length}</span>
        </h2>
        <button className="text-link" onClick={onLayers}>
          <BookOpen size={14} />
          分层笔记
        </button>
      </div>
      {(notes.length >= 4 || query) && (
        <label className="reader-note-search">
          <Search size={14} />
          <span className="sr-only">搜索阅读笔记</span>
          <input
            placeholder="搜索笔记或标签"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setLimit(8);
            }}
          />
        </label>
      )}
      <div className="paper-notes-list">
        {filtered.slice(0, limit).map((note) => (
          <article
            key={note.id}
            id={"reading-note-" + note.id}
            className={"paper-note-card note-" + note.color}
          >
            <div className="paper-note-heading">
              <h3>{note.title}</h3>
              <time dateTime={note.updatedAt}>
                {relativeDate(note.updatedAt)}
              </time>
            </div>
            {!!note.quote && (
              <button
                className="paper-note-quote"
                onClick={() => onLocate(note)}
                title="回到原文位置"
              >
                {note.quote}
              </button>
            )}
            <div className="paper-note-body">
              <MarkdownPreview body={note.content || "这条笔记还没有正文。"} />
            </div>
            <div className="paper-note-footer">
              <div className="paper-note-tags">
                {note.kind === "translation" && (
                  <span className="translation-tag">翻译</span>
                )}
                {note.tags.map((tag) => (
                  <button key={tag} onClick={() => setQuery(tag)}>
                    {tag}
                  </button>
                ))}
                {note.page && (
                  <button
                    className="paper-page-link"
                    onClick={() => onLocate(note)}
                  >
                    第 {note.page} 页
                  </button>
                )}
              </div>
              <div>
                <button
                  className="icon-button"
                  aria-label={"编辑笔记：" + note.title}
                  disabled={busy}
                  onClick={() => onEdit(note)}
                >
                  <Pencil size={14} />
                </button>
                <button
                  className="icon-button"
                  aria-label={"删除笔记：" + note.title}
                  disabled={busy}
                  onClick={() => onDelete(note)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
      {!filtered.length && (
        <div className="paper-no-notes">
          <FileText size={25} strokeWidth={1.3} />
          <strong>{query ? "没有找到相关笔记" : "把阅读变成自己的理解"}</strong>
          <p>
            {query
              ? "换个关键词，或清空当前筛选。"
              : "记录一个问题、一段摘录，或一个新的研究线索。"}
          </p>
          {query && (
            <button className="text-link" onClick={() => setQuery("")}>
              清空筛选
            </button>
          )}
        </div>
      )}
      {filtered.length > limit && (
        <button
          className="reader-more-notes"
          onClick={() => setLimit((value) => value + 8)}
        >
          <MoreHorizontal size={16} />
          显示更多笔记
        </button>
      )}
      <button className="reader-add-note" disabled={busy} onClick={onAdd}>
        <span>
          <Plus size={19} />
          添加笔记
        </span>
        <small>支持 Markdown、公式与原文页码引用</small>
      </button>
    </div>
  );
}
