import { useState } from "react";
import {
  Bookmark,
  BookOpen,
  ChevronRight,
  FileText,
  Plus,
  Trash2,
} from "lucide-react";
import type { PaperBookmark } from "@yanshan/content";
import type { ReadingNote } from "../lib/paper-reader.mjs";
import type { OutlineEntry } from "./types";

export default function ReaderNavigation({
  outline,
  pages,
  page,
  notes,
  bookmarks,
  onPageChange,
  onOpenNote,
  onAddBookmark,
  onRemoveBookmark,
  busy,
}: {
  outline: OutlineEntry[];
  pages: number;
  page: number;
  notes: ReadingNote[];
  bookmarks: PaperBookmark[];
  onPageChange: (page: number) => void;
  onOpenNote: (note: ReadingNote) => void;
  onAddBookmark: () => void;
  onRemoveBookmark: (bookmark: PaperBookmark) => void;
  busy: boolean;
}) {
  const [tab, setTab] = useState("outline");
  const active = outline
    .filter((item) => item.page && item.page <= page)
    .sort((a, b) => (b.page || 0) - (a.page || 0) || b.depth - a.depth)[0]?.id;
  return (
    <aside className="reader-navigation reader-surface">
      <div className="reader-panel-tabs" role="tablist" aria-label="阅读导航">
        <button
          role="tab"
          aria-selected={tab === "outline"}
          onClick={() => setTab("outline")}
        >
          <BookOpen size={16} />
          目录
        </button>
        <button
          role="tab"
          aria-selected={tab === "notes"}
          onClick={() => setTab("notes")}
        >
          <FileText size={16} />
          笔记<span>{notes.length}</span>
        </button>
        <button
          role="tab"
          aria-selected={tab === "bookmarks"}
          onClick={() => setTab("bookmarks")}
        >
          <Bookmark size={15} />
          书签<span>{bookmarks.length}</span>
        </button>
      </div>
      <div className="reader-navigation-body" role="tabpanel">
        {tab === "outline" &&
          (outline.length ? (
            <nav className="paper-outline" aria-label="论文目录">
              {outline.map((item) => (
                <button
                  key={item.id}
                  className={active === item.id ? "active" : ""}
                  style={{ paddingLeft: 12 + item.depth * 14 }}
                  disabled={!item.page}
                  title={
                    item.page
                      ? "第 " + item.page + " 页"
                      : "该目录项没有可跳转的页码"
                  }
                  onClick={() => item.page && onPageChange(item.page)}
                >
                  <ChevronRight size={13} />
                  <span>{item.title}</span>
                  <small>{item.page}</small>
                </button>
              ))}
            </nav>
          ) : (
            <div className="reader-outline-empty">
              <BookOpen size={24} strokeWidth={1.4} />
              <h3>{pages ? "这份原文没有内置目录" : "目录随原文展开"}</h3>
              <p>
                {pages
                  ? "可以按页阅读，并用书签留下重要位置。"
                  : "导入 PDF 后，在这里查看目录与阅读位置。"}
              </p>
              {pages > 0 && (
                <div className="paper-page-grid" aria-label="PDF 页码导航">
                  {Array.from({ length: Math.min(pages, 300) }, (_, index) => (
                    <button
                      className={page === index + 1 ? "active" : ""}
                      key={index}
                      onClick={() => onPageChange(index + 1)}
                      aria-label={"跳到第 " + (index + 1) + " 页"}
                    >
                      {index + 1}
                    </button>
                  ))}
                </div>
              )}
              {pages > 300 && (
                <small>此处显示前 300 页，可在工具栏输入其他页码。</small>
              )}
            </div>
          ))}
        {tab === "notes" &&
          (notes.length ? (
            <div className="reader-note-index">
              {notes.map((note) => (
                <button key={note.id} onClick={() => onOpenNote(note)}>
                  <span className={"note-index-mark color-" + note.color} />
                  <span>
                    <strong>{note.title}</strong>
                    <small>
                      {note.page ? "第 " + note.page + " 页" : "文献笔记"} ·{" "}
                      {note.kind === "translation" ? "翻译" : "理解与整理"}
                    </small>
                  </span>
                  <ChevronRight size={14} />
                </button>
              ))}
            </div>
          ) : (
            <div className="reader-nav-empty">
              <FileText size={25} strokeWidth={1.3} />
              <h3>让理解有迹可循</h3>
              <p>在右侧添加笔记，或选择原文摘录。</p>
            </div>
          ))}
        {tab === "bookmarks" && (
          <div className="reader-bookmarks">
            <button
              className="reader-add-bookmark"
              disabled={!pages || busy}
              onClick={onAddBookmark}
            >
              <Plus size={15} />
              添加当前页书签
            </button>
            {bookmarks.length ? (
              bookmarks.map((bookmark) => (
                <div
                  className={
                    "reader-bookmark-row " +
                    (bookmark.page === page ? "active" : "")
                  }
                  key={bookmark.id}
                >
                  <button onClick={() => onPageChange(bookmark.page)}>
                    <Bookmark size={15} />
                    <span>
                      {bookmark.label}
                      <small>第 {bookmark.page} 页</small>
                    </span>
                  </button>
                  <button
                    className="icon-button"
                    disabled={busy}
                    aria-label={"删除书签：" + bookmark.label}
                    onClick={() => onRemoveBookmark(bookmark)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))
            ) : (
              <div className="reader-nav-empty">
                <Bookmark size={25} strokeWidth={1.3} />
                <h3>记住值得回看的地方</h3>
                <p>书签与当前 PDF 绑定，保存后可再次打开。</p>
              </div>
            )}
          </div>
        )}
      </div>
      <div className="reader-progress">
        <div>
          <span>阅读位置</span>
          <strong>
            {pages ? Math.round((page / pages) * 100) + "%" : "未开始"}
          </strong>
        </div>
        <progress
          aria-label="阅读位置"
          value={pages ? page : 0}
          max={pages || 1}
        />
        <p>
          {pages ? "第 " + page + " / " + pages + " 页" : "关联 PDF 后开始阅读"}
        </p>
      </div>
    </aside>
  );
}
