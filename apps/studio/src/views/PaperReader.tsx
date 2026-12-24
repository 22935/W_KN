import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  BookmarkPlus,
  CalendarDays,
  Check,
  ChevronDown,
  Download,
  FileText,
  Folder,
  Languages,
  LoaderCircle,
  NotebookPen,
  Paperclip,
  PenLine,
  Save,
  Share2,
  Star,
  Tag,
  Upload,
  X,
} from "lucide-react";
import type { PaperAnnotation, PaperBookmark, PaperNote } from "@yanshan/content";
import type { Asset, ContentDocument, ViewProps } from "../types";
import { Button, Modal } from "../components/Shared";
import { download, downloadBlob, errorText, upload } from "../api";
import {
  exportReadingNotes,
  getReaderState,
  getReadingNotes,
  makeCitation,
  toCslRecord,
  type ReadingNote,
} from "../lib/paper-reader.mjs";
import ReaderNavigation from "../reader/ReaderNavigation";
import ReaderNotes from "../reader/ReaderNotes";
import ReaderAnnotations from "../reader/ReaderAnnotations";
import ReaderResources from "../reader/ReaderResources";
import TranslationPanel from "../reader/TranslationPanel";
import {
  NoteDialog,
  MetadataDialog,
  LayerNotesDialog,
} from "../reader/PaperDialogs";
import { usePaperSession } from "../reader/usePaperSession";
import type { AnnotationDraft, OutlineEntry, PdfSelection } from "../reader/types";
import "../reader/reader.css";

const PdfReader = lazy(() => import("../reader/PdfReader"));
type NoteDraft = {
  note?: ReadingNote;
  selection?: PdfSelection;
  kind?: "note" | "translation";
  content?: string;
};

export default function PaperReader({
  initial,
  state,
  reload,
  notify,
  open,
  setDirty,
  onBack,
}: ViewProps & {
  initial: ContentDocument | null;
  setDirty: (value: boolean) => void;
  onBack: () => void;
}) {
  const session = usePaperSession({ initial, reload, notify });
  const { doc, reader, dirty, busy, patch, patchReader, persist, current } =
    session;
  const [imported, setImported] = useState<Asset[]>([]);
  const [uploading, setUploading] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const assets = [
    ...state.assets,
    ...imported.filter(
      (item) => !state.assets.some((existing) => existing.id === item.id),
    ),
  ].filter((item) => doc.assetIds.includes(item.id));
  const pdfs = assets.filter((item) => item.mime === "application/pdf");
  const pdf =
    pdfs.find((item) => item.id === selectedId) ||
    pdfs.find((item) => item.id === reader.pdfAssetId) ||
    pdfs[0];
  const [page, setPage] = useState(reader.lastPage || 1);
  const [pages, setPages] = useState(0);
  const [outline, setOutline] = useState<OutlineEntry[]>([]);
  const [rightTab, setRightTab] = useState("notes");
  const [mobile, setMobile] = useState("pdf");
  const [noteDraft, setNoteDraft] = useState<NoteDraft | null>(null);
  const [metadataOpen, setMetadataOpen] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const [bookmarkOpen, setBookmarkOpen] = useState(false);
  const [bookmarkLabel, setBookmarkLabel] = useState("");
  const [dialogDirty, setDialogDirty] = useState(false);
  const [translationDirty, setTranslationDirty] = useState(false);
  const [translationSelection, setTranslationSelection] = useState<
    PdfSelection | undefined
  >();
  const [translationKey, setTranslationKey] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const jump = useRef<{ assetId: string; page: number } | null>(null);
  const uploadInput = useRef<HTMLInputElement>(null);
  const blocked = busy || uploading;
  const notes = getReadingNotes(doc);
  const bookmarks = reader.bookmarks.filter((item) => item.assetId === pdf?.id);
  const annotations = pdf
    ? reader.annotations.filter((item) => item.assetId === pdf.id)
    : [];
  const annotationQueue = useRef<Promise<unknown>>(Promise.resolve());
  const project = state.projects.find((item) => item.id === doc.projectId);

  useEffect(() => {
    setDirty(dirty || dialogDirty || translationDirty || busy || uploading);
  }, [dirty, dialogDirty, translationDirty, busy, uploading, setDirty]);
  useEffect(() => {
    if (!session.conflict) return;
    setNoteDraft(null);
    setMetadataOpen(false);
    setLayersOpen(false);
    setBookmarkOpen(false);
    setDialogDirty(false);
  }, [session.conflict]);
  useEffect(() => {
    setPages(0);
    setOutline([]);
  }, [pdf?.id]);
  useEffect(() => {
    if (!pdf) {
      setPage(1);
      return;
    }
    const key = "yanshan-reading:" + (doc.id || "draft") + ":" + pdf.id;
    let next = reader.pdfAssetId === pdf.id ? reader.lastPage : 1;
    try {
      const stored = Number(localStorage.getItem(key));
      if (Number.isInteger(stored) && stored > 0) next = stored;
    } catch {
      /* Reading works without local preferences. */
    }
    if (jump.current?.assetId === pdf.id) {
      next = jump.current.page;
      jump.current = null;
    }
    setPage(Math.max(1, next));
  }, [pdf?.id, doc.id]);
  const go = (next: number) => {
    const safe = Math.max(1, Math.min(pages || 100000, next));
    setPage(safe);
    if (pdf)
      try {
        localStorage.setItem(
          "yanshan-reading:" + (doc.id || "draft") + ":" + pdf.id,
          String(safe),
        );
      } catch {
        /* Persisted on the next explicit save as well. */
      }
  };
  const located = (next: ContentDocument) => ({
    ...next,
    metadata: {
      ...next.metadata,
      reader: {
        ...getReaderState(next.metadata),
        ...(pdf ? { pdfAssetId: pdf.id, lastPage: page } : {}),
      },
    },
  });
  const save = async (next = current.current) => persist(located(next));
  const closeDialogs = () => {
    setNoteDraft(null);
    setMetadataOpen(false);
    setLayersOpen(false);
    setBookmarkOpen(false);
    setDialogDirty(false);
  };
  const addNote = () => {
    setRightTab("notes");
    setMobile("notes");
    setNoteDraft({
      ...(pdf && pages
        ? { selection: { text: "", page, assetId: pdf.id } }
        : {}),
    });
  };
  const saveNote = async (note: ReadingNote | PaperNote) => {
    const next = current.current;
    let changed: ContentDocument;
    if ("legacyKey" in note && note.legacyKey)
      changed =
        note.legacyKey === "body"
          ? { ...next, body: note.content }
          : {
              ...next,
              metadata: { ...next.metadata, [note.legacyKey]: note.content },
            };
    else {
      const reading = getReaderState(next.metadata);
      changed = {
        ...next,
        metadata: {
          ...next.metadata,
          reader: {
            ...reading,
            notes: [
              ...reading.notes.filter((item) => item.id !== note.id),
              note as PaperNote,
            ],
          },
        },
      };
    }
    const saved = await save(changed);
    if (saved) {
      setDialogDirty(false);
      if (note.kind === "translation") {
        setTranslationDirty(false);
        setTranslationSelection(undefined);
        setTranslationKey((value) => value + 1);
      }
      setRightTab("notes");
    }
    return Boolean(saved);
  };
  const deleteNote = async (note: ReadingNote) => {
    if (!confirm("删除笔记“" + note.title + "”？此操作不会删除原文。")) return;
    const next = current.current;
    if (note.legacyKey)
      await save(
        note.legacyKey === "body"
          ? { ...next, body: "" }
          : { ...next, metadata: { ...next.metadata, [note.legacyKey]: "" } },
      );
    else {
      const reading = getReaderState(next.metadata);
      await save({
        ...next,
        metadata: {
          ...next.metadata,
          reader: {
            ...reading,
            notes: reading.notes.filter((item) => item.id !== note.id),
          },
        },
      });
    }
  };
  const locateNote = (note: ReadingNote) => {
    setRightTab("notes");
    setMobile(note.page ? "pdf" : "notes");
    if (note.page && note.assetId) {
      if (!pdfs.some((item) => item.id === note.assetId)) {
        notify("这条笔记的 PDF 未关联到当前文献");
        return;
      }
      if (pdf?.id !== note.assetId) {
        jump.current = { assetId: note.assetId, page: note.page };
        setSelectedId(note.assetId);
      } else go(note.page);
    }
    requestAnimationFrame(() =>
      document
        .getElementById("reading-note-" + note.id)
        ?.scrollIntoView({ block: "nearest", behavior: "smooth" }),
    );
  };
  const openBookmark = () => {
    if (!pdf || !pages) return;
    setBookmarkLabel(
      outline.find((item) => item.page === page)?.title || "第 " + page + " 页",
    );
    setBookmarkOpen(true);
  };
  const removeBookmark = async (bookmark: PaperBookmark) => {
    const reading = getReaderState(current.current.metadata);
    await save({
      ...current.current,
      metadata: {
        ...current.current.metadata,
        reader: {
          ...reading,
          bookmarks: reading.bookmarks.filter(
            (item) => item.id !== bookmark.id,
          ),
        },
      },
    });
  };
  // 批注在页面绘制时立即落库：串行排队，避免连续落笔互相覆盖。
  const queueAnnotationSave = () => {
    annotationQueue.current = annotationQueue.current.then(async () => {
      await save();
    });
    return annotationQueue.current;
  };
  const addAnnotation = (draft: AnnotationDraft) => {
    const latest = getReaderState(current.current.metadata);
    const now = new Date().toISOString();
    const annotation: PaperAnnotation = {
      id: crypto.randomUUID(),
      ...draft,
      createdAt: now,
      updatedAt: now,
    };
    patchReader({ annotations: [...latest.annotations, annotation] });
    void queueAnnotationSave();
  };
  const removeAnnotation = (id: string) => {
    const latest = getReaderState(current.current.metadata);
    patchReader({
      annotations: latest.annotations.filter((item) => item.id !== id),
    });
    void queueAnnotationSave();
  };
  const editAnnotation = (id: string, text: string) => {
    const latest = getReaderState(current.current.metadata);
    const now = new Date().toISOString();
    patchReader({
      annotations: latest.annotations.map((item) =>
        item.id === id ? { ...item, text, updatedAt: now } : item,
      ),
    });
    void queueAnnotationSave();
  };
  const locateAnnotation = (annotation: PaperAnnotation) => {
    setRightTab("annotations");
    setMobile("pdf");
    if (pdf?.id === annotation.assetId && annotation.page !== page)
      go(annotation.page);
  };
  const importPdf = async (file: File) => {
    if (blocked) return;
    if (!/\.pdf$/i.test(file.name)) {
      notify("这里接受 PDF 原文，其他资源可在资源库整理");
      return;
    }
    if (file.size > 50000000) {
      notify("PDF 大小不能超过 50 MB");
      return;
    }
    setUploading(true);
    try {
      const asset = await upload(file);
      setImported((items) => [
        ...items.filter((item) => item.id !== asset.id),
        asset,
      ]);
      const latest = current.current;
      const reading = getReaderState(latest.metadata);
      const next = {
        ...latest,
        title: latest.title.trim() || file.name.replace(/\.pdf$/i, ""),
        assetIds: [...new Set([...latest.assetIds, asset.id])],
        metadata: {
          ...latest.metadata,
          reader: {
            ...reading,
            pdfAssetId: asset.id,
            lastPage: 1,
            readingStatus:
              reading.readingStatus === "unread"
                ? ("reading" as const)
                : reading.readingStatus,
          },
        },
      };
      patch(next);
      setSelectedId(asset.id);
      setPage(1);
      await persist(next);
    } catch (cause) {
      notify(errorText(cause));
    } finally {
      setUploading(false);
    }
  };
  const copyText = async (text: string, message: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify(message);
    } catch {
      notify("剪贴板暂时不可用，请通过导出保存内容");
    }
  };
  const exportFile = (kind: "notes" | "csl") => {
    const title = (doc.title || "阅读文献").replace(/[\\/:*?"<>|]/g, "-");
    const content =
      kind === "notes"
        ? exportReadingNotes(doc)
        : JSON.stringify([toCslRecord(doc)], null, 2);
    downloadBlob(
      new Blob([content], {
        type:
          kind === "notes"
            ? "text/markdown;charset=utf-8"
            : "application/json;charset=utf-8",
      }),
      title + (kind === "notes" ? "-阅读笔记.md" : ".csl.json"),
    );
  };
  const prepareSummary = () => {
    const text =
      doc.description ||
      doc.metadata.overview ||
      "请在外部工具中附上需要分析的论文原文。";
    void copyText(
      "请依据提供的论文内容，整理研究问题、方法、证据、局限和需要继续阅读的问题。不要补造结论。\n\n文献：" +
        doc.title +
        "\n\n" +
        text,
      "摘要提示已复制。当前为手动辅助，不会自动发送 PDF。",
    );
  };

  return (
    <div className="paper-reading-workspace" data-mobile-view={mobile}>
      <div className="paper-reading-breadcrumb">
        <button className="text-link" onClick={onBack}>
          <ArrowLeft size={18} />
          返回
        </button>
        <span />
        论文阅读
        <div className="paper-save-indicator" role="status">
          <span className={"status-dot " + (dirty ? "unsaved" : "")} />
          {uploading
            ? "正在导入原文…"
            : busy
              ? "正在保存…"
              : dirty
                ? "有未保存修改"
                : "已保存 · v" + doc.version}
        </div>
      </div>
      <header className="paper-document-header">
        <div className={"paper-document-type " + (!pdf ? "without-pdf" : "")}>
          {pdf ? "PDF" : <BookOpen size={25} strokeWidth={1.4} />}
        </div>
        <div className="paper-document-heading">
          <div>
            <label className="sr-only" htmlFor="reader-paper-title">
              文档标题
            </label>
            <input
              id="reader-paper-title"
              aria-label="文档标题"
              placeholder="输入论文标题，开始整理阅读资料"
              value={doc.title}
              maxLength={200}
              disabled={blocked}
              onChange={(event) => patch({ title: event.target.value })}
            />
            <button
              className="icon-button paper-metadata-trigger"
              aria-label="编辑文献信息"
              disabled={blocked}
              onClick={() => setMetadataOpen(true)}
            >
              <ChevronDown size={16} />
            </button>
          </div>
          <div className="paper-document-meta">
            <span>
              <NotebookPen size={14} />
              {doc.metadata.authors || "待补充作者"}
            </span>
            <span>
              <CalendarDays size={14} />
              {doc.metadata.year || "年份未填"}
            </span>
            {doc.tags.length > 0 && (
              <span>
                <Tag size={14} />
                {doc.tags.slice(0, 3).join(" · ")}
              </span>
            )}
            <span>
              <Folder size={14} />
              {project?.name || "研究资料"}
            </span>
          </div>
        </div>
        <div className="paper-document-actions">
          <button
            className={
              "button secondary " + (reader.favorite ? "paper-is-favorite" : "")
            }
            aria-pressed={reader.favorite}
            aria-label={reader.favorite ? "取消收藏" : "收藏文献"}
            disabled={blocked}
            onClick={async () => {
              patchReader({ favorite: !reader.favorite });
              await save();
            }}
          >
            <Star size={15} fill={reader.favorite ? "currentColor" : "none"} />
            <span>{reader.favorite ? "已收藏" : "收藏"}</span>
          </button>
          <button
            className="button secondary"
            aria-label="复制文献引用"
            onClick={() =>
              void copyText(
                makeCitation(doc),
                "文献引用已复制，私人 PDF 和笔记不会被公开",
              )
            }
          >
            <Share2 size={15} />
            <span>引用</span>
          </button>
          <details className="paper-export-menu">
            <summary className="button secondary">
              <Download size={15} />
              <span>导出</span>
              <ChevronDown size={12} />
            </summary>
            <div>
              <button
                disabled={!pdf}
                onClick={(event) => {
                  event.currentTarget
                    .closest("details")
                    ?.removeAttribute("open");
                  if (pdf)
                    void download(
                      "/v1/assets/" + pdf.id + "/file?download=1",
                      pdf.name,
                    ).catch((cause) => notify(errorText(cause)));
                }}
              >
                <Download size={14} />
                下载 PDF 原文
              </button>
              <button
                onClick={(event) => {
                  exportFile("notes");
                  event.currentTarget
                    .closest("details")
                    ?.removeAttribute("open");
                }}
              >
                <FileText size={14} />
                导出阅读笔记
              </button>
              <button
                onClick={(event) => {
                  exportFile("csl");
                  event.currentTarget
                    .closest("details")
                    ?.removeAttribute("open");
                }}
              >
                <Paperclip size={14} />
                导出 CSL-JSON 引用
              </button>
            </div>
          </details>
          <Button
            secondary={!dirty}
            disabled={blocked}
            onClick={async () => {
              await save();
            }}
          >
            <Save size={15} />
            <span>保存</span>
          </Button>
          <Button
            className="paper-enter-notes"
            disabled={blocked}
            onClick={() => {
              setRightTab("notes");
              setMobile("notes");
              document
                .querySelector(".reader-add-note")
                ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
            }}
          >
            <span>进入笔记</span>
            <ArrowRight size={16} />
          </Button>
        </div>
      </header>
      <div
        className="paper-mobile-switcher"
        role="group"
        aria-label="阅读工作区面板"
      >
        <button
          aria-pressed={mobile === "outline"}
          onClick={() => setMobile("outline")}
        >
          <BookOpen size={16} />
          目录与书签
        </button>
        <button
          aria-pressed={mobile === "pdf"}
          onClick={() => setMobile("pdf")}
        >
          <FileText size={16} />
          论文原文
        </button>
        <button
          aria-pressed={mobile === "notes"}
          onClick={() => setMobile("notes")}
        >
          <NotebookPen size={16} />
          笔记与资料
        </button>
      </div>
      <div className="paper-reading-grid">
        <ReaderNavigation
          outline={outline}
          pages={pages}
          page={page}
          notes={notes}
          bookmarks={bookmarks}
          onPageChange={go}
          onOpenNote={(note) => {
            locateNote(note);
            setMobile("notes");
          }}
          onAddBookmark={openBookmark}
          onRemoveBookmark={(bookmark) => void removeBookmark(bookmark)}
          busy={blocked}
        />
        <section
          className="paper-reader-center reader-surface"
          aria-label="论文原文"
        >
          {pdf ? (
            <Suspense
              fallback={
                <div className="pdf-loading">
                  <LoaderCircle size={28} className="spin" />
                  <strong>正在准备本地阅读器</strong>
                </div>
              }
            >
              <PdfReader
                asset={pdf}
                page={page}
                annotations={annotations}
                onAddAnnotation={addAnnotation}
                onDeleteAnnotation={removeAnnotation}
                onEditAnnotation={editAnnotation}
                onPageChange={go}
                onReady={(total, entries) => {
                  setPages(total);
                  setOutline(entries);
                  setPage((value) => Math.min(Math.max(1, value), total));
                }}
                notify={notify}
                onSelection={(selection, action) => {
                  if (action === "translation") {
                    if (
                      translationDirty &&
                      !confirm("当前有未保存的翻译内容，替换原文片段？")
                    )
                      return;
                    setTranslationSelection(selection);
                    setTranslationKey((value) => value + 1);
                    setTranslationDirty(false);
                    setRightTab("translation");
                    setMobile("notes");
                  } else {
                    setNoteDraft({ selection });
                    setRightTab("notes");
                  }
                }}
              />
            </Suspense>
          ) : (
            <div
              className={"paper-pdf-empty " + (dragOver ? "is-drag-over" : "")}
              onDragOver={(event) => {
                event.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragOver(false);
                const file = event.dataTransfer.files[0];
                if (file) void importPdf(file);
              }}
            >
              <div className="paper-empty-art">
                <FileText size={45} strokeWidth={1.1} />
                <span>PDF</span>
              </div>
              <p className="eyebrow">READ, QUESTION, UNDERSTAND</p>
              <h2>翻开一篇论文，开始新的理解</h2>
              <p>
                将 PDF 拖到这里，或选择本地原文。
                <br />
                文献信息、笔记与资料会在同一处积累。
              </p>
              <Button
                disabled={blocked}
                onClick={() => uploadInput.current?.click()}
              >
                {uploading ? (
                  <LoaderCircle size={16} className="spin" />
                ) : (
                  <Upload size={16} />
                )}
                {uploading ? "正在导入…" : "导入 PDF 原文"}
              </Button>
              <button
                className="text-link"
                onClick={() => setMetadataOpen(true)}
              >
                先记录文献信息
                <ArrowRight size={14} />
              </button>
              <small>支持 PDF · 最大 50 MB · 保存在本地</small>
            </div>
          )}
          <input
            ref={uploadInput}
            className="sr-only"
            type="file"
            aria-label="导入 PDF 原文"
            accept=".pdf,application/pdf"
            disabled={blocked}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void importPdf(file);
              event.target.value = "";
            }}
          />
        </section>
        <aside className="reader-right reader-surface">
          <div
            className="reader-panel-tabs"
            role="tablist"
            aria-label="阅读辅助面板"
          >
            <button
              role="tab"
              aria-selected={rightTab === "notes"}
              onClick={() => setRightTab("notes")}
            >
              <NotebookPen size={16} />
              阅读笔记
            </button>
            <button
              role="tab"
              aria-selected={rightTab === "annotations"}
              onClick={() => setRightTab("annotations")}
            >
              <PenLine size={16} />
              批注
              {annotations.length > 0 && <span>{annotations.length}</span>}
            </button>
            <button
              role="tab"
              aria-selected={rightTab === "resources"}
              onClick={() => setRightTab("resources")}
            >
              <Paperclip size={16} />
              相关资料
            </button>
            <button
              role="tab"
              aria-selected={rightTab === "translation"}
              onClick={() => setRightTab("translation")}
            >
              <Languages size={16} />
              翻译
            </button>
          </div>
          <div className="reader-right-scroll">
            <div hidden={rightTab !== "notes"}>
              <ReaderNotes
                notes={notes}
                overview={doc.metadata.overview || ""}
                busy={blocked}
                onAdd={addNote}
                onEdit={(note) => setNoteDraft({ note })}
                onDelete={(note) => void deleteNote(note)}
                onLocate={locateNote}
                onLayers={() => setLayersOpen(true)}
                onPrompt={prepareSummary}
              />
            </div>
            <div hidden={rightTab !== "annotations"}>
              <ReaderAnnotations
                annotations={annotations}
                busy={blocked}
                onLocate={locateAnnotation}
                onDelete={(annotation) => removeAnnotation(annotation.id)}
              />
            </div>
            <div hidden={rightTab !== "resources"}>
              <ReaderResources
                doc={doc}
                state={state}
                assets={assets}
                selectedId={pdf?.id || ""}
                onSelect={(id) => {
                  setSelectedId(id);
                  patchReader({ pdfAssetId: id, lastPage: 1 });
                }}
                onUpload={(file) => void importPdf(file)}
                onOpen={open}
                notify={notify}
                busy={blocked}
              />
            </div>
            <div hidden={rightTab !== "translation"}>
              <TranslationPanel
                key={translationKey}
                doc={doc}
                selection={translationSelection}
                onDirty={setTranslationDirty}
                notify={notify}
                onAdd={(content, selected) =>
                  setNoteDraft({
                    kind: "translation",
                    content,
                    ...(selected ? { selection: selected } : {}),
                  })
                }
              />
            </div>
          </div>
          <div className="reader-panel-status">
            <span className="status-dot" />
            本地资料 · 私人阅读空间
          </div>
        </aside>
      </div>
      {noteDraft && (
        <NoteDialog
          note={noteDraft.note}
          selection={noteDraft.selection}
          kind={noteDraft.kind}
          initialContent={noteDraft.content}
          onDirty={() => setDialogDirty(true)}
          onClose={() => {
            if (!blocked) closeDialogs();
          }}
          onSave={saveNote}
        />
      )}
      {metadataOpen && (
        <MetadataDialog
          doc={doc}
          state={state}
          onDirty={() => setDialogDirty(true)}
          onClose={() => {
            if (!blocked) closeDialogs();
          }}
          onSave={async (next) => Boolean(await save(next))}
        />
      )}
      {layersOpen && (
        <LayerNotesDialog
          doc={doc}
          onDirty={() => setDialogDirty(true)}
          onClose={() => {
            if (!blocked) closeDialogs();
          }}
          onSave={async (next) => Boolean(await save(next))}
        />
      )}
      {bookmarkOpen && pdf && (
        <Modal
          label="添加阅读书签"
          onClose={closeDialogs}
          className="paper-bookmark-modal"
        >
          <div className="dialog-heading">
            <div>
              <p className="eyebrow">A PLACE TO RETURN TO</p>
              <h2>记住这个位置</h2>
              <p>
                第 {page} 页 · {pdf.name}
              </p>
            </div>
            <button
              className="icon-button"
              aria-label="关闭书签编辑"
              onClick={closeDialogs}
            >
              <X size={19} />
            </button>
          </div>
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              const latest = current.current;
              const reading = getReaderState(latest.metadata);
              const existing = reading.bookmarks.find(
                (item) => item.assetId === pdf.id && item.page === page,
              );
              const bookmark = {
                id: existing?.id || crypto.randomUUID(),
                assetId: pdf.id,
                page,
                label: bookmarkLabel.trim() || "第 " + page + " 页",
              };
              const saved = await save({
                ...latest,
                metadata: {
                  ...latest.metadata,
                  reader: {
                    ...reading,
                    bookmarks: [
                      ...reading.bookmarks.filter(
                        (item) => item.id !== bookmark.id,
                      ),
                      bookmark,
                    ],
                  },
                },
              });
              if (saved) closeDialogs();
            }}
          >
            <label>
              书签名称
              <input
                autoFocus
                aria-label="书签名称"
                maxLength={180}
                value={bookmarkLabel}
                onChange={(event) => {
                  setBookmarkLabel(event.target.value);
                  setDialogDirty(true);
                }}
              />
            </label>
            <div className="dialog-actions">
              <Button secondary onClick={closeDialogs}>
                取消
              </Button>
              <Button type="submit">
                <BookmarkPlus size={15} />
                保存书签
              </Button>
            </div>
          </form>
        </Modal>
      )}
      {session.conflict && (
        <Modal
          label="阅读文献版本冲突"
          onClose={() => session.setConflict(null)}
        >
          <div className="dialog-heading">
            <div>
              <p className="eyebrow">YOUR CHANGES ARE SAFE</p>
              <h2>另一处已有新的修改</h2>
              <p>已保存版本 v{session.conflict.version}，当前修改已保留。</p>
            </div>
          </div>
          <p className="paper-conflict-description">
            先导出当前笔记或保留副本，再决定是否载入新版本。不会自动覆盖任意一方。
          </p>
          <div className="paper-conflict-actions">
            <Button secondary onClick={() => exportFile("notes")}>
              <Download size={15} />
              导出当前笔记
            </Button>
            <Button
              secondary
              onClick={async () => {
                await persist(
                  {
                    ...current.current,
                    title: (current.current.title || "阅读文献") + "（副本）",
                  },
                  true,
                );
              }}
            >
              保留为副本
            </Button>
            <Button secondary onClick={() => session.setConflict(null)}>
              继续保留本地稿
            </Button>
            <Button onClick={session.loadLatest}>载入最新文献</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
