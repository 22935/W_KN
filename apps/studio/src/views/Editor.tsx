import { useEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import {
  ArrowLeft,
  Save,
  Download,
  History,
  ImagePlus,
  Send,
  Trash2,
  Paperclip,
  BookOpen,
  FileCode2,
  Network,
  Feather,
  SlidersHorizontal,
  Palette,
  Check,
  Eye,
  EyeOff,
  X,
} from "lucide-react";
import { marked } from "marked";
import type { ContentDocument, ViewProps } from "../types";
import AiAssistPanel from "../components/AiAssistPanel";
import { kindLabels } from "../types";
import { saveAxis } from "../lib/status.mjs";
import { insertBlock } from "../lib/markdown-edit.mjs";
import {
  TYPOGRAPHY_WIDTHS,
  buildRichExport,
  htmlToPlainText,
  looksLikeHtml,
  normalizeTypography,
  richHtmlToMarkdown,
  sanitizeRichHtml,
} from "../lib/rich-text.mjs";
import { Button, Modal } from "../components/Shared";
import MarkdownEditor from "../components/MarkdownEditor";
import MarkdownPreview from "../components/MarkdownPreview";
import RichTextEditor from "../components/RichTextEditor";
import {
  api,
  ApiError,
  errorText,
  upload,
  downloadBlob,
  download,
} from "../api";
const BACKGROUNDS = [
  { id: "mist", label: "山岚", swatch: "linear-gradient(135deg,#e8f1f2,#cfdfe3)" },
  { id: "paper", label: "素白", swatch: "#ffffff" },
  { id: "warm", label: "宣纸", swatch: "linear-gradient(135deg,#f8f0e1,#eadbc2)" },
  { id: "sage", label: "护眼", swatch: "linear-gradient(135deg,#eef4ea,#dce8d6)" },
  { id: "night", label: "夜读", swatch: "linear-gradient(135deg,#2b323b,#171b21)" },
] as const;
type BackgroundId = (typeof BACKGROUNDS)[number]["id"];
const BACKGROUND_KEY = "wkn-editor-background";
type Draft = Omit<
  ContentDocument,
  "id" | "createdAt" | "updatedAt" | "version" | "schemaVersion"
> &
  Partial<
    Pick<
      ContentDocument,
      "id" | "createdAt" | "updatedAt" | "version" | "schemaVersion"
    >
  >;
const LATEX_TEMPLATE = `\\documentclass{article}
\\usepackage{amsmath}
\\usepackage{ctex}

\\title{论文标题}
\\author{作者}
\\date{\\today}

\\begin{document}
\\maketitle

\\begin{abstract}
在这里写摘要。
\\end{abstract}

\\section{引言}
研究问题是什么？为什么重要？

\\section{方法}
方法如何组织？

\\section{结果}
证据与讨论。

\\end{document}
`;

const blank = (
  kind: ContentDocument["kind"],
  format: ContentDocument["format"] = kind === "diagram"
    ? "mermaid"
    : kind === "note"
      ? "html"
      : "markdown",
): Draft => ({
  title: "",
  body:
    format === "latex"
      ? LATEX_TEMPLATE
      : kind === "diagram"
        ? "flowchart LR\n  A[提出问题] --> B[建立模型]\n  B --> C[实验验证]\n  C --> D[形成理解]"
        : "",
  kind,
  format,
  description: "",
  tags: [],
  status: "draft",
  projectId: null,
  assetIds: [],
  metadata: {
    date: new Date().toLocaleDateString("en-CA"),
    category: "技术探索",
  },
});

/** 随笔使用富文本 HTML；早期以 Markdown 保存的随笔或模板正文在打开时一次性转换。 */
const prepareDraft = (draft: Draft): Draft => {
  if (draft.kind !== "note") return draft;
  const source = draft.body.trim();
  if (!source) return { ...draft, format: "html", body: "" };
  const body = looksLikeHtml(source)
    ? sanitizeRichHtml(source)
    : (marked.parse(source, { async: false }) as string);
  return { ...draft, format: "html", body };
};
export default function Editor({
  state,
  reload,
  notify,
  initial,
  initialBody = "",
  kind = "article",
  format,
  setDirty,
  onBack,
  backLabel = "返回内容库",
}: ViewProps & {
  initial: ContentDocument | null;
  initialBody?: string;
  kind?: ContentDocument["kind"];
  format?: ContentDocument["format"];
  setDirty: (dirty: boolean) => void;
  onBack: () => void;
  backLabel?: string;
}) {
  const [doc, setDoc] = useState<Draft>(() =>
    prepareDraft(
      initial || {
        ...blank(kind, format),
        ...(initialBody ? { body: initialBody } : {}),
      },
    ),
  );
  const [dirty, setLocalDirty] = useState(!initial?.id);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState("overview");
  const [tagDraft, setTagDraft] = useState("");
  const canvasRef = useRef<HTMLDivElement>(null);
  // CSDN 分栏：预览开关与左右比例可调，偏好记在本地。
  const [previewOpen, setPreviewOpen] = useState(() => {
    try {
      if (localStorage.getItem("wkn-csdn-preview") === "off") return false;
    } catch {
      // 隐私模式下忽略本地存储读取失败。
    }
    return true;
  });
  const [split, setSplit] = useState(() => {
    try {
      const stored = Number(localStorage.getItem("wkn-csdn-split"));
      if (Number.isFinite(stored) && stored >= 30 && stored <= 70) return stored;
    } catch {
      // 隐私模式下忽略本地存储读取失败。
    }
    return 50;
  });
  const [background, setBackground] = useState<BackgroundId>(() => {
    try {
      const stored = localStorage.getItem(BACKGROUND_KEY);
      if (BACKGROUNDS.some((item) => item.id === stored))
        return stored as BackgroundId;
    } catch {
      // 隐私模式下忽略本地存储读取失败。
    }
    return "mist";
  });
  const [backgroundOpen, setBackgroundOpen] = useState(false);
  const [revisions, setRevisions] = useState<ContentDocument[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [properties, setProperties] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [conflict, setConflict] = useState<ContentDocument | null>(null);
  const [tagsText, setTagsText] = useState(doc.tags.join(", "));
  useEffect(() => {
    setDirty(dirty);
  }, [dirty, setDirty]);
  const update = (value: Partial<Draft>) => {
    setDoc((old) => ({ ...old, ...value }));
    setLocalDirty(true);
  };
  // 用函数式更新，连续输入时不会读到过期的 metadata。
  const meta = (key: string, value: string) => {
    setDoc((old) => ({ ...old, metadata: { ...old.metadata, [key]: value } }));
    setLocalDirty(true);
  };
  async function save() {
    setSaving(true);
    try {
      const saved = await api<ContentDocument>(
        doc.id ? `/v1/documents/${doc.id}` : "/v1/documents",
        doc.id ? "PUT" : "POST",
        { ...doc, expectedVersion: doc.version },
      );
      setDoc(saved);
      setLocalDirty(false);
      setDirty(false);
      await reload();
      notify("已保存到本机");
      return saved;
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && doc.id) {
        try {
          setConflict(await api<ContentDocument>(`/v1/documents/${doc.id}`));
        } catch {
          // Keep the local draft intact even if the follow-up read fails.
        }
      }
      notify(errorText(e));
      return null;
    } finally {
      setSaving(false);
    }
  }
  const saveState = saveAxis({
    dirty,
    conflict: Boolean(conflict),
    saving,
  });
  const attached = state.assets.filter((a) => doc.assetIds.includes(a.id));
  const isLatex = doc.format === "latex";
  // 三类编辑体验：随笔用所见即所得富文本，技术博客复刻 CSDN 分栏 Markdown，论文与图解保留源码。
  const isRichNote = doc.kind === "note" && !isLatex;
  const isCsdn =
    doc.kind === "article" && doc.format === "markdown" && !isLatex;
  const typography = normalizeTypography(doc.metadata.typography);
  const setTypography = (next: ContentDocument["metadata"]["typography"]) => {
    setDoc((old) => ({
      ...old,
      metadata: { ...old.metadata, typography: next },
    }));
    setLocalDirty(true);
  };
  const togglePreview = () => {
    setPreviewOpen((open) => {
      const next = !open;
      try {
        localStorage.setItem("wkn-csdn-preview", next ? "on" : "off");
      } catch {
        // 隐私模式下忽略本地存储写入失败。
      }
      return next;
    });
  };
  const startSplitDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    event.preventDefault();
    const rect = canvas.getBoundingClientRect();
    let current = split;
    const move = (pointer: PointerEvent) => {
      const ratio = ((pointer.clientX - rect.left) / rect.width) * 100;
      current = Math.min(70, Math.max(30, Math.round(ratio)));
      setSplit(current);
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      try {
        localStorage.setItem("wkn-csdn-split", String(current));
      } catch {
        // 隐私模式下忽略本地存储写入失败。
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
  };
  // 论文分层笔记写在 metadata 的对应层里，其余情况直接改正文。
  const isLayerNote = !isLatex && doc.kind === "paper" && tab !== "body";
  const activeText = isLayerNote
    ? String(doc.metadata[tab as keyof typeof doc.metadata] || "")
    : doc.body;
  const setActiveText = (value: string) =>
    isLayerNote ? meta(tab, value) : update({ body: value });
  const sourceLabel = isLatex
    ? "LaTeX 源码"
    : doc.kind === "paper"
      ? "论文分层笔记"
      : "正文源码";
  // 只有 Markdown 正文使用格式工具栏；LaTeX 与 Mermaid 保持纯源码。
  const markdownToolbar = !isLatex && doc.kind !== "diagram";
  const attach = async (file: File) => {
    try {
      const asset = await upload(file);
      // 图片追加到正文末尾：随笔写入富文本图片段落，Markdown 用 insertBlock 保证留出空行。
      const image = asset.mime.startsWith("image/")
        ? isRichNote
          ? `${doc.body}<p><img src="/api/v1/assets/${asset.id}/file" alt="${asset.name.replace(/["&<>]/g, "")}"></p>`
          : insertBlock(
              doc.body,
              { start: doc.body.length, end: doc.body.length },
              `![${asset.name.replace(/[[\]]/g, "")}](/api/v1/assets/${asset.id}/file)`,
            ).text
        : doc.body;
      update({
        assetIds: [...new Set([...doc.assetIds, asset.id])],
        body: image,
      });
      await reload();
      notify("资源已导入，请保存文档以保留关联");
    } catch (e) {
      notify(errorText(e));
    }
  };

  // 次要功能收进工具栏右侧的紧凑图标，不单独占用一整行。
  const utilityActions = (
    <>
      {isCsdn && (
        <button
          type="button"
          className="md-tool csdn-preview-toggle"
          aria-label="切换预览"
          aria-pressed={previewOpen}
          title={previewOpen ? "收起实时预览" : "展开实时预览"}
          onMouseDown={(event) => event.preventDefault()}
          onClick={togglePreview}
        >
          {previewOpen ? <Eye size={15} /> : <EyeOff size={15} />}
          <span>预览</span>
        </button>
      )}
      <div className="editor-tools">
      <div className="tool-group">
        <button
          onClick={() => setProperties(!properties)}
          aria-label="文档属性"
          title="文档属性"
          aria-expanded={properties}
        >
          <SlidersHorizontal size={15} />
        </button>
        <label className="file-tool" title="添加资源" aria-label="添加资源">
          <ImagePlus size={15} />
          <span className="sr-only">添加资源</span>
          <input
            type="file"
            accept=".png,.jpg,.jpeg,.gif,.webp,.pdf,.drawio,.md"
            onChange={(e) => {
              if (e.target.files?.[0]) void attach(e.target.files[0]);
              e.target.value = "";
            }}
          />
        </label>
        {!isLatex && !isRichNote && (
          <button
            onClick={() => {
              const snippet =
                "```mermaid\nflowchart LR\n  A[提出问题] --> B[建立模型]\n  B --> C[实验验证]\n  C --> D[形成理解]\n```";
              const at = { start: doc.body.length, end: doc.body.length };
              update({ body: insertBlock(doc.body, at, snippet).text });
              notify("已插入图解源码");
            }}
            aria-label="插入图解"
            title="插入图解"
          >
            <Network size={15} />
          </button>
        )}
        <button
          onClick={() => setAiOpen(!aiOpen)}
          aria-label="写作辅助"
          title="写作辅助"
          aria-expanded={aiOpen}
        >
          <Feather size={15} />
        </button>
        {state.templates.some((t) => t.kind !== "prompt") && (
          <label className="template-tool" title="插入模板">
            <FileCode2 size={15} />
            <span className="sr-only">插入模板</span>
            <select
              value=""
              aria-label="插入模板"
              onChange={(e) => {
                const template = state.templates.find(
                  (t) => t.id === e.target.value,
                );
                if (!template) return;
                if (isRichNote) {
                  const html = marked.parse(template.body, {
                    async: false,
                  }) as string;
                  update({ body: doc.body ? doc.body + html : html });
                } else {
                  const at = { start: doc.body.length, end: doc.body.length };
                  update({
                    body: doc.body
                      ? insertBlock(doc.body, at, template.body).text
                      : template.body,
                  });
                }
                notify(`已插入模板：${template.title}`);
              }}
            >
              <option value="">选择模板…</option>
              {state.templates
                .filter((t) => t.kind !== "prompt")
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
            </select>
          </label>
        )}
        <button
          disabled={!doc.id}
          onClick={async () => {
            try {
              setRevisions(
                await api<ContentDocument[]>(
                  `/v1/documents/${doc.id}/snapshots`,
                ),
              );
              setShowHistory(true);
            } catch (e) {
              notify(errorText(e));
            }
          }}
          aria-label="版本"
          title="版本快照"
        >
          <History size={15} />
        </button>
      </div>
      </div>
    </>
  );

  const canPublish = ["article", "note"].includes(doc.kind);
  const publish = async () => {
    if (!confirm("将当前版本写入博客公开目录？提交推送后会对外可见。")) return;
    const saved = await save();
    if (!saved) return;
    try {
      const result = await api<{ message: string }>(
        `/v1/documents/${saved.id}/publish`,
        "POST",
        { expectedVersion: saved.version },
      );
      setDoc(await api<ContentDocument>(`/v1/documents/${saved.id}`));
      await reload();
      notify(result.message);
    } catch (e) {
      notify(errorText(e));
    }
  };
  const exportCurrent = () => {
    const name = doc.title || "未命名";
    if (isRichNote) {
      // 随笔导出为带排版样式的独立 HTML，完整保留字体、字号、行距与页宽。
      downloadBlob(
        new Blob(
          [buildRichExport({ title: name, html: doc.body, typography })],
          { type: "text/html;charset=utf-8" },
        ),
        `${name}.html`,
      );
      return;
    }
    downloadBlob(
      new Blob([doc.body], { type: "text/plain;charset=utf-8" }),
      `${name}.${
        doc.format === "latex" ? "tex" : doc.kind === "diagram" ? "mmd" : "md"
      }`,
    );
  };
  const addTag = (raw: string) => {
    const value = raw.trim().replace(/\s+/g, " ").slice(0, 60);
    setTagDraft("");
    if (!value || doc.tags.includes(value) || doc.tags.length >= 20) return;
    const tags = [...doc.tags, value];
    update({ tags });
    setTagsText(tags.join(", "));
  };

  const footerActions = (
    <>
      <span className="editor-footer-note">内容保存在本机，不会自动公开</span>
      {doc.id && (
        <>
          <button
            className="editor-footer-action"
            onClick={async () => {
              if (dirty) {
                notify("请先保存当前修改，再创建版本快照");
                return;
              }
              try {
                await api(`/v1/documents/${doc.id}/snapshots`, "POST", {});
                notify("版本快照已保留");
              } catch (e) {
                notify(errorText(e));
              }
            }}
          >
            <History size={13} />
            保留快照
          </button>
          <button
            className="editor-footer-action danger"
            aria-label="删除文档"
            title="删除文档"
            onClick={async () => {
              if (!confirm("删除本地文档？已导出的公开文件会保留。"))
                return;
              try {
                await api(`/v1/documents/${doc.id}`, "DELETE");
                setDirty(false);
                setLocalDirty(false);
                await reload();
                onBack();
              } catch (e) {
                notify(errorText(e));
              }
            }}
          >
            <Trash2 size={13} />
          </button>
        </>
      )}
      {canPublish && !isCsdn && (
        <button className="editor-footer-action" onClick={() => void publish()}>
          <Send size={13} />
          写入公开目录
        </button>
      )}
    </>
  );

  return (
    <div
      className="editor-page"
      data-editor-bg={background}
      data-editor-kind={isRichNote ? "note" : isCsdn ? "article" : "source"}
      style={
        isRichNote
          ? ({ "--doc-width": TYPOGRAPHY_WIDTHS[typography.width] } as CSSProperties)
          : undefined
      }
    >
      <div className="editor-heading">
        <button className="text-link" onClick={onBack}>
          <ArrowLeft size={16} />
          {backLabel}
        </button>
        {isCsdn && (
          <div className="csdn-brand" aria-hidden="true">
            <span className="csdn-brand-mark">CSDN</span>
            <span className="csdn-brand-title">创作中心 · 写文章</span>
          </div>
        )}
        <div className="editor-save-state">
          <span
            className={`status-dot ${saveState.tone === "danger" ? "unsaved" : ""}`}
          />
          {saveState.label}
          {!dirty && !conflict && !saving && ` · v${doc.version || 1}`}
        </div>
        <div className="actions">
          <div className="editor-bg-picker">
            <button
              type="button"
              className="icon-button editor-bg-trigger"
              aria-label="切换背景"
              aria-expanded={backgroundOpen}
              title="切换编辑背景"
              onClick={() => setBackgroundOpen((open) => !open)}
            >
              <Palette size={16} />
            </button>
            {backgroundOpen && (
              <div className="editor-bg-menu" role="menu" aria-label="编辑背景">
                {BACKGROUNDS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={background === item.id}
                    className={background === item.id ? "is-active" : ""}
                    onClick={() => {
                      setBackground(item.id);
                      setBackgroundOpen(false);
                      try {
                        localStorage.setItem(BACKGROUND_KEY, item.id);
                      } catch {
                        // 隐私模式下忽略本地存储写入失败。
                      }
                    }}
                  >
                    <span
                      className="bg-swatch"
                      style={{ background: item.swatch }}
                    />
                    <span>{item.label}</span>
                    {background === item.id && <Check size={13} />}
                  </button>
                ))}
              </div>
            )}
          </div>
          <Button secondary onClick={exportCurrent}>
            <Download size={15} />
            <span className="hide-small">导出</span>
          </Button>
          <Button
            className="editor-save"
            onClick={async () => {
              await save();
            }}
          >
            <Save size={15} />
            保存
          </Button>
          {isCsdn && canPublish && (
            <Button className="editor-publish" onClick={() => void publish()}>
              <Send size={14} />
              发布文章
            </Button>
          )}
        </div>
      </div>
      <div className="editor-title">
        <label className="sr-only" htmlFor="document-title">
          文档标题
        </label>
        <input
          id="document-title"
          value={doc.title}
          onChange={(e) => update({ title: e.target.value })}
          placeholder={
            doc.kind === "paper"
              ? "请输入论文标题"
              : isRichNote
                ? "输入随笔标题"
                : "请输入文章标题（5～100个字）"
          }
          maxLength={200}
        />
      </div>
      {isCsdn && (
        <div className="csdn-meta-row">
          <div className="csdn-tags" aria-label="文章标签">
            {doc.tags.map((tag) => (
              <span className="csdn-tag" key={tag}>
                {tag}
                <button
                  type="button"
                  aria-label={`移除标签 ${tag}`}
                  onClick={() => {
                    const tags = doc.tags.filter((item) => item !== tag);
                    update({ tags });
                    setTagsText(tags.join(", "));
                  }}
                >
                  <X size={11} />
                </button>
              </span>
            ))}
            <input
              className="csdn-tag-input"
              aria-label="添加文章标签"
              placeholder="添加文章标签，回车确认"
              value={tagDraft}
              onChange={(e) => setTagDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === "," || e.key === "，") {
                  e.preventDefault();
                  addTag(tagDraft);
                } else if (
                  e.key === "Backspace" &&
                  !tagDraft &&
                  doc.tags.length
                ) {
                  const tags = doc.tags.slice(0, -1);
                  update({ tags });
                  setTagsText(tags.join(", "));
                }
              }}
              onBlur={() => addTag(tagDraft)}
            />
          </div>
          <span className="csdn-title-count" aria-hidden="true">
            {doc.title.length}/100
          </span>
        </div>
      )}
      {aiOpen && (
        <AiAssistPanel
          documentId={doc.id ?? null}
          documentTitle={doc.title}
          documentBody={isRichNote ? htmlToPlainText(doc.body) : doc.body}
          templates={state.templates}
          notify={notify}
          reload={reload}
          onClose={() => setAiOpen(false)}
        />
      )}
      {properties && (
        <section className="properties-grid">
          <label>
            内容类型
            <select
              value={doc.kind}
              onChange={(e) => {
                const next = e.target.value as ContentDocument["kind"];
                if (doc.format === "latex") {
                  update({ kind: next });
                  return;
                }
                if (next === "diagram") {
                  update({ kind: next, format: "mermaid" });
                  return;
                }
                if (next === "note") {
                  const body = looksLikeHtml(doc.body)
                    ? doc.body
                    : doc.body.trim()
                      ? (marked.parse(doc.body, { async: false }) as string)
                      : "";
                  update({ kind: next, format: "html", body });
                  return;
                }
                // 其余类型使用 Markdown：来自富文本随笔时先转回 Markdown 源码。
                const body =
                  doc.format === "html" ? richHtmlToMarkdown(doc.body) : doc.body;
                update({ kind: next, format: "markdown", body });
              }}
            >
              {Object.entries(kindLabels).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            所属项目
            <select
              value={doc.projectId || ""}
              onChange={(e) => update({ projectId: e.target.value || null })}
            >
              <option value="">不属于项目</option>
              {state.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            标签（逗号分隔）
            <input
              value={tagsText}
              onChange={(e) => {
                setTagsText(e.target.value);
                update({
                  tags: e.target.value
                    .split(/[,，]/)
                    .map((v) => v.trim())
                    .filter(Boolean),
                });
              }}
            />
          </label>
          <label>
            文档状态
            <select
              value={doc.status}
              onChange={(e) =>
                update({ status: e.target.value as Draft["status"] })
              }
            >
              <option value="draft">草稿</option>
              <option value="ready">就绪</option>
              <option value="archived">归档</option>
            </select>
          </label>
          {doc.kind === "paper" ? (
            <>
              <label>
                作者
                <input
                  value={doc.metadata.authors || ""}
                  onChange={(e) => meta("authors", e.target.value)}
                />
              </label>
              <label>
                DOI
                <input
                  value={doc.metadata.doi || ""}
                  onChange={(e) => meta("doi", e.target.value)}
                />
              </label>
              <label>
                年份
                <input
                  value={doc.metadata.year || ""}
                  onChange={(e) => meta("year", e.target.value)}
                />
              </label>
            </>
          ) : (
            <>
              <label>
                发布日期
                <input
                  type="date"
                  value={doc.metadata.date || ""}
                  onChange={(e) => meta("date", e.target.value)}
                />
              </label>
              <label>
                分类
                <input
                  value={doc.metadata.category || ""}
                  onChange={(e) => meta("category", e.target.value)}
                />
              </label>
              <label>
                原文来源
                <input
                  value={doc.metadata.source || ""}
                  onChange={(e) => meta("source", e.target.value)}
                />
              </label>
            </>
          )}
          <label>
            关联已有资源
            <select
              value=""
              onChange={(e) => {
                if (e.target.value)
                  update({
                    assetIds: [...new Set([...doc.assetIds, e.target.value])],
                  });
              }}
            >
              <option value="">选择资源…</option>
              {state.assets.map((a) => (
                <option value={a.id} key={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
        </section>
      )}
      {attached.length > 0 && (
        <div className="attached-resources">
          {attached.map((asset) => (
            <span className="resource-chip" key={asset.id}>
              <Paperclip size={12} />
              <button
                onClick={() =>
                  void download(
                    `/v1/assets/${asset.id}/file?download=1`,
                    asset.name,
                  ).catch((e) => notify(errorText(e)))
                }
              >
                {asset.name}
              </button>
              <button
                aria-label={`解除关联 ${asset.name}`}
                onClick={() =>
                  update({
                    assetIds: doc.assetIds.filter((id) => id !== asset.id),
                  })
                }
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      {doc.kind === "paper" && !isLatex && (
        <div className="paper-layer-bar">
          <BookOpen size={18} />
          <span>分层阅读</span>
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
        </div>
      )}
      <div
        className={
          "editor-canvas" +
          (isRichNote ? " rich-canvas" : "") +
          (isCsdn ? " csdn-canvas" : "") +
          (isCsdn && previewOpen ? " is-split" : "")
        }
        ref={canvasRef}
        style={
          isCsdn
            ? ({ "--csdn-split": `${split}%` } as CSSProperties)
            : undefined
        }
      >
        <section className="source-pane">
          {isRichNote ? (
            <RichTextEditor
              id="body-editor"
              label="随笔正文"
              value={activeText}
              onChange={setActiveText}
              typography={doc.metadata.typography}
              onTypographyChange={setTypography}
              placeholder="从这里开始写。选中文字可改字体、字号与颜色，右上角「排版」调整整篇的字体、行距与页宽。"
              onSave={() => void save()}
              toolbarExtra={utilityActions}
              statusExtra={footerActions}
            />
          ) : (
            <MarkdownEditor
              id="body-editor"
              label={sourceLabel}
              value={activeText}
              onChange={setActiveText}
              toolbar
              formatToolbar={markdownToolbar}
              toolbarExtra={utilityActions}
              statusExtra={footerActions}
              formatLabel={
                isLatex
                  ? "LaTeX"
                  : doc.kind === "diagram"
                    ? "Mermaid"
                    : "Markdown"
              }
              onSave={() => void save()}
              placeholder={
                isLatex
                  ? "\\section{引言}\n\n在这里写 LaTeX 源码。"
                  : doc.kind === "paper"
                    ? "研究问题是什么？方法如何组织？证据与局限在哪里？\n\n在这一层记录你的理解。"
                    : isCsdn
                      ? "开始编写 Markdown 正文，右侧会实时预览。"
                      : "## 从这里开始\n\n写下你的第一句话。\n\n支持代码、表格和 $LaTeX$ 公式。"
              }
            />
          )}
        </section>
        {isCsdn && previewOpen && (
          <>
            <div
              className="csdn-splitter"
              role="separator"
              aria-orientation="vertical"
              aria-label="调整分栏宽度"
              title="拖动调整编辑与预览宽度"
              onPointerDown={startSplitDrag}
            />
            <section className="csdn-preview-pane" aria-label="实时预览">
              <MarkdownPreview body={activeText} />
            </section>
          </>
        )}
      </div>
      {showHistory && (
        <Modal label="版本快照" onClose={() => setShowHistory(false)}>
          <div className="section-heading">
            <h2>留住每一稿</h2>
            <button
              autoFocus
              className="text-link"
              onClick={() => setShowHistory(false)}
            >
              关闭 ×
            </button>
          </div>
          {revisions.length ? (
            revisions.map((revision, i) => (
              <div key={revision.id} className="revision-row">
                <div>
                  <strong>快照 {revisions.length - i}</strong>
                  <p>
                    {new Date(revision.createdAt || "").toLocaleString("zh-CN")}
                  </p>
                </div>
                <Button
                  secondary
                  onClick={() => {
                    if (dirty && !confirm("用快照替换未保存内容？")) return;
                    update({
                      body: revision.body,
                      metadata: { ...doc.metadata, ...revision.metadata },
                      title: revision.title,
                      description: revision.description,
                      tags: revision.tags,
                      assetIds: revision.assetIds,
                    });
                    setTagsText(revision.tags.join(", "));
                    setShowHistory(false);
                  }}
                >
                  载入为修改稿
                </Button>
              </div>
            ))
          ) : (
            <p className="muted">还没有快照。保存后点击“保留快照”。</p>
          )}
        </Modal>
      )}
      {conflict && (
        <Modal label="文档版本冲突" onClose={() => setConflict(null)}>
          <h2>这份文档已有新的一稿</h2>
          <p className="muted">
            当前修改仍保留在编辑器中。请先核对两个版本，下载本地稿后再载入最新稿。
          </p>
          <details>
            <summary>本地修改 · v{doc.version}</summary>
            <pre className="conflict-source">
              {[
                doc.title,
                doc.body,
                ...["overview", "structure", "reading"].map(
                  (key) => doc.metadata[key as keyof typeof doc.metadata] || "",
                ),
              ]
                .filter(Boolean)
                .join("\n\n")}
            </pre>
          </details>
          <details>
            <summary>已保存版本 · v{conflict.version}</summary>
            <pre className="conflict-source">
              {[
                conflict.title,
                conflict.body,
                ...["overview", "structure", "reading"].map(
                  (key) =>
                    conflict.metadata[key as keyof typeof conflict.metadata] ||
                    "",
                ),
              ]
                .filter(Boolean)
                .join("\n\n")}
            </pre>
          </details>
          <div className="actions">
            <Button
              secondary
              onClick={() =>
                downloadBlob(
                  new Blob([JSON.stringify(doc, null, 2)], {
                    type: "application/json;charset=utf-8",
                  }),
                  `${doc.title || "未命名"}-本地修改.json`,
                )
              }
            >
              下载本地修改
            </Button>
            <Button secondary onClick={() => setConflict(null)}>
              继续保留本地稿
            </Button>
            <Button
              onClick={() => {
                if (
                  !confirm("载入已保存的最新稿会替换当前未保存修改，确定继续？")
                )
                  return;
                setDoc(conflict);
                setTagsText(conflict.tags.join(", "));
                setLocalDirty(false);
                setDirty(false);
                setConflict(null);
              }}
            >
              载入最新稿
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
