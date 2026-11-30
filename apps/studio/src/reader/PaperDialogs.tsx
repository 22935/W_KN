import { useState } from "react";
import { BookOpen, Check, Download, Save, X } from "lucide-react";
import type { PaperNote, PaperReaderState } from "@yanshan/content";
import type { ContentDocument, State } from "../types";
import type { ReadingNote } from "../lib/paper-reader.mjs";
import { getReaderState } from "../lib/paper-reader.mjs";
import { Button, Modal } from "../components/Shared";
import type { PdfSelection } from "./types";

export function NoteDialog({
  note,
  selection,
  kind = "note",
  initialContent = "",
  onClose,
  onSave,
  onDirty,
}: {
  note?: ReadingNote;
  selection?: PdfSelection;
  kind?: "note" | "translation";
  initialContent?: string;
  onClose: () => void;
  onSave: (note: PaperNote | ReadingNote) => Promise<boolean>;
  onDirty: () => void;
}) {
  const [title, setTitle] = useState(
    note?.title || (kind === "translation" ? "翻译笔记" : ""),
  );
  const [content, setContent] = useState(note?.content || initialContent);
  const [id] = useState(() => note?.id || crypto.randomUUID());
  const [tags, setTags] = useState(note?.tags.join(", ") || "");
  const [color, setColor] = useState<PaperNote["color"]>(
    note?.color || "green",
  );
  const [error, setError] = useState("");
  const quote = note?.quote || selection?.text || "";
  const page = note?.page || selection?.page;
  const assetId = note?.assetId || selection?.assetId;
  return (
    <Modal
      label={note ? "编辑阅读笔记" : "添加阅读笔记"}
      onClose={onClose}
      className="paper-note-modal"
    >
      <div className="dialog-heading">
        <div>
          <p className="eyebrow">A THOUGHT WORTH KEEPING</p>
          <h2>{note ? "编辑笔记" : "留下你的理解"}</h2>
          <p>
            {page
              ? "原文定位：第 " + page + " 页"
              : "笔记与当前文献关联，保存在本地。"}
          </p>
        </div>
        <button
          className="icon-button"
          aria-label="关闭笔记编辑"
          onClick={onClose}
        >
          <X size={19} />
        </button>
      </div>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (!title.trim()) {
            setError("请为笔记填写标题");
            return;
          }
          const now = new Date().toISOString();
          const value = {
            ...note,
            id,
            title: title.trim(),
            content,
            tags: tags
              .split(/[,，]/)
              .map((tag) => tag.trim())
              .filter(Boolean)
              .slice(0, 8),
            color,
            kind: note?.kind || kind,
            quote,
            ...(page && assetId ? { page, assetId } : {}),
            createdAt: note?.createdAt || now,
            updatedAt: now,
          } as PaperNote | ReadingNote;
          if (await onSave(value)) onClose();
        }}
      >
        <label>
          笔记标题
          <input
            autoFocus
            aria-label="笔记标题"
            value={title}
            maxLength={200}
            readOnly={Boolean(note?.legacyKey)}
            onChange={(event) => {
              setTitle(event.target.value);
              setError("");
              onDirty();
            }}
            placeholder="例如：关于方法创新的理解"
            required
          />
        </label>
        {quote && (
          <blockquote className="paper-source-quote">
            <span>原文摘录{page ? " · 第 " + page + " 页" : ""}</span>
            {quote}
          </blockquote>
        )}
        <label>
          笔记内容
          <textarea
            aria-label="笔记内容"
            rows={8}
            value={content}
            maxLength={200000}
            onChange={(event) => {
              setContent(event.target.value);
              onDirty();
            }}
            placeholder="写下你的理解，支持 Markdown、公式与引用。"
          />
        </label>
        {!note?.legacyKey && (
          <div className="note-form-bottom">
            <label>
              标签
              <input
                aria-label="笔记标签"
                value={tags}
                onChange={(event) => {
                  setTags(event.target.value);
                  onDirty();
                }}
                placeholder="用逗号分隔，例如：方法, DMD"
              />
            </label>
            <fieldset>
              <legend>笔记标记</legend>
              {(["green", "orange", "slate"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  className={"note-color color-" + value}
                  aria-label={
                    value === "green"
                      ? "青绿标记"
                      : value === "orange"
                        ? "陶土标记"
                        : "灰色标记"
                  }
                  aria-pressed={color === value}
                  onClick={() => {
                    setColor(value);
                    onDirty();
                  }}
                >
                  {color === value && <Check size={13} />}
                </button>
              ))}
            </fieldset>
          </div>
        )}
        {error && (
          <p className="inline-error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <Button secondary onClick={onClose}>
            取消
          </Button>
          <Button type="submit">
            <Save size={15} />
            保存笔记
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function MetadataDialog({
  doc,
  state,
  onClose,
  onSave,
  onDirty,
}: {
  doc: ContentDocument;
  state: State;
  onClose: () => void;
  onSave: (next: ContentDocument) => Promise<boolean>;
  onDirty: () => void;
}) {
  const [draft, setDraft] = useState(doc);
  const [tagText, setTagText] = useState(doc.tags.join(", "));
  const reader = getReaderState(draft.metadata);
  const update = (changes: Partial<ContentDocument>) => {
    setDraft((previous) => ({ ...previous, ...changes }));
    onDirty();
  };
  const meta = (key: string, value: string) =>
    update({ metadata: { ...draft.metadata, [key]: value } });
  const reading = (changes: Partial<PaperReaderState>) =>
    update({
      metadata: { ...draft.metadata, reader: { ...reader, ...changes } },
    });
  return (
    <Modal label="文献信息" onClose={onClose} className="paper-metadata-modal">
      <div className="dialog-heading">
        <div>
          <p className="eyebrow">KEEP THE CONTEXT</p>
          <h2>文献信息</h2>
          <p>先把资料收好，之后再慢慢补全。</p>
        </div>
        <button
          className="icon-button"
          aria-label="关闭文献信息"
          onClick={onClose}
        >
          <X size={19} />
        </button>
      </div>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (await onSave(draft)) onClose();
        }}
      >
        <label>
          文档标题
          <input
            aria-label="文档标题"
            required
            maxLength={200}
            value={draft.title}
            onChange={(event) => update({ title: event.target.value })}
          />
        </label>
        <div className="paper-metadata-grid">
          <label>
            作者
            <input
              value={draft.metadata.authors || ""}
              onChange={(event) => meta("authors", event.target.value)}
              placeholder="多位作者使用分号分隔"
              maxLength={1000}
            />
          </label>
          <label>
            年份
            <input
              value={draft.metadata.year || ""}
              onChange={(event) => meta("year", event.target.value)}
              placeholder="2026"
              maxLength={10}
            />
          </label>
          <label>
            文献类型
            <select
              value={reader.itemType}
              onChange={(event) =>
                reading({
                  itemType: event.target.value as PaperReaderState["itemType"],
                })
              }
            >
              <option value="journalArticle">期刊论文</option>
              <option value="conferencePaper">会议论文</option>
              <option value="preprint">预印本</option>
              <option value="book">图书</option>
              <option value="thesis">学位论文</option>
              <option value="report">报告</option>
              <option value="document">其他文献</option>
            </select>
          </label>
          <label>
            出版物
            <input
              value={reader.publication}
              onChange={(event) => reading({ publication: event.target.value })}
              maxLength={500}
            />
          </label>
          <label>
            DOI
            <input
              value={draft.metadata.doi || ""}
              onChange={(event) => meta("doi", event.target.value)}
              maxLength={200}
            />
          </label>
          <label>
            原文来源
            <input
              type="url"
              value={draft.metadata.source || ""}
              onChange={(event) => meta("source", event.target.value)}
              placeholder="https://…"
              maxLength={2000}
            />
          </label>
          <label>
            所属项目
            <select
              value={draft.projectId || ""}
              onChange={(event) =>
                update({ projectId: event.target.value || null })
              }
            >
              <option value="">未归入项目</option>
              {state.projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            阅读状态
            <select
              value={reader.readingStatus}
              onChange={(event) =>
                reading({
                  readingStatus: event.target
                    .value as PaperReaderState["readingStatus"],
                })
              }
            >
              <option value="unread">待读</option>
              <option value="reading">阅读中</option>
              <option value="done">已读完</option>
            </select>
          </label>
          <label>
            卷号
            <input
              value={reader.volume}
              onChange={(event) => reading({ volume: event.target.value })}
              maxLength={100}
            />
          </label>
          <label>
            期号
            <input
              value={reader.issue}
              onChange={(event) => reading({ issue: event.target.value })}
              maxLength={100}
            />
          </label>
          <label>
            页码范围
            <input
              value={reader.pages}
              onChange={(event) => reading({ pages: event.target.value })}
              placeholder="例如 1–18"
              maxLength={100}
            />
          </label>
        </div>
        <label>
          文献标签
          <input
            aria-label="文献标签"
            value={tagText}
            onChange={(event) => {
              setTagText(event.target.value);
              update({
                tags: event.target.value
                  .split(/[,，]/)
                  .map((tag) => tag.trim())
                  .filter(Boolean)
                  .slice(0, 20),
              });
            }}
            placeholder="用逗号分隔"
          />
        </label>
        <label>
          摘要
          <textarea
            rows={3}
            value={draft.description}
            maxLength={500}
            onChange={(event) => update({ description: event.target.value })}
          />
        </label>
        <div className="dialog-actions">
          <Button secondary onClick={onClose}>
            取消
          </Button>
          <Button type="submit">
            <Save size={15} />
            保存文献信息
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function LayerNotesDialog({
  doc,
  onClose,
  onSave,
  onDirty,
}: {
  doc: ContentDocument;
  onClose: () => void;
  onSave: (next: ContentDocument) => Promise<boolean>;
  onDirty: () => void;
}) {
  const [tab, setTab] = useState("overview");
  const [draft, setDraft] = useState(doc);
  return (
    <Modal
      label="论文分层笔记"
      onClose={onClose}
      className="paper-layers-modal"
    >
      <div className="dialog-heading">
        <div>
          <p className="eyebrow">READ, QUESTION, UNDERSTAND</p>
          <h2>分层阅读笔记</h2>
          <p>保留原来的笔记结构，持续补充你的理解。</p>
        </div>
        <button
          className="icon-button"
          aria-label="关闭分层笔记"
          onClick={onClose}
        >
          <X size={19} />
        </button>
      </div>
      <div className="tabs">
        {[
          ["overview", "一 · 概览"],
          ["structure", "二 · 结构"],
          ["reading", "三 · 精读"],
          ["body", "自由笔记"],
        ].map(([id, label]) => (
          <button
            key={id}
            className={tab === id ? "active" : ""}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <label className="sr-only" htmlFor="paper-layer-content">
        论文分层笔记
      </label>
      <textarea
        id="paper-layer-content"
        value={
          tab === "body"
            ? draft.body
            : String(draft.metadata[tab as keyof typeof draft.metadata] || "")
        }
        rows={12}
        onChange={(event) => {
          setDraft(
            tab === "body"
              ? { ...draft, body: event.target.value }
              : {
                  ...draft,
                  metadata: { ...draft.metadata, [tab]: event.target.value },
                },
          );
          onDirty();
        }}
        placeholder="研究问题是什么？方法、证据与局限在哪里？"
      />
      <div className="dialog-actions">
        <Button secondary onClick={onClose}>
          取消
        </Button>
        <Button
          onClick={async () => {
            if (await onSave(draft)) onClose();
          }}
        >
          <Save size={15} />
          保存分层笔记
        </Button>
      </div>
    </Modal>
  );
}
