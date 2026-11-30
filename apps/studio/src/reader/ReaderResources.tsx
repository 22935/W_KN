import {
  ArrowRight,
  Download,
  FileText,
  Folder,
  Paperclip,
  Upload,
} from "lucide-react";
import type { Asset, ContentDocument, State } from "../types";
import { kindLabels } from "../types";
import { download, errorText } from "../api";

export default function ReaderResources({
  doc,
  assets,
  selectedId,
  state,
  onSelect,
  onUpload,
  onOpen,
  notify,
  busy,
}: {
  doc: ContentDocument;
  assets: Asset[];
  selectedId: string;
  state: State;
  onSelect: (id: string) => void;
  onUpload: (file: File) => void;
  onOpen: (doc: ContentDocument) => void;
  notify: (value: string) => void;
  busy: boolean;
}) {
  const related = state.documents
    .filter(
      (item) =>
        item.id !== doc.id &&
        ((Boolean(doc.projectId) && item.projectId === doc.projectId) ||
          (doc.tags.length > 0 &&
            item.tags.some((tag) => doc.tags.includes(tag)))),
    )
    .slice(0, 10);
  const project = state.projects.find((item) => item.id === doc.projectId);
  return (
    <div className="reader-resources-content">
      <h2>
        原文与附件 <span>{assets.length}</span>
      </h2>
      <p className="reader-panel-description">
        同一份文献可以关联多份资料，页码笔记绑定各自的原文。
      </p>
      <div className="reader-attachment-list">
        {assets.map((asset) => (
          <article
            key={asset.id}
            className={selectedId === asset.id ? "active" : ""}
          >
            <span className="reader-file-icon">
              {asset.mime === "application/pdf" ? (
                "PDF"
              ) : (
                <Paperclip size={17} />
              )}
            </span>
            <button
              className="reader-attachment-open"
              disabled={asset.mime !== "application/pdf" || busy}
              onClick={() => onSelect(asset.id)}
            >
              <strong>{asset.name}</strong>
              <small>
                {(asset.size / 1000000).toFixed(1)} MB{" "}
                {selectedId === asset.id ? "· 当前原文" : ""}
              </small>
            </button>
            <button
              className="icon-button"
              aria-label={"下载附件：" + asset.name}
              onClick={() =>
                void download(
                  "/v1/assets/" + asset.id + "/file?download=1",
                  asset.name,
                ).catch((cause) => notify(errorText(cause)))
              }
            >
              <Download size={15} />
            </button>
          </article>
        ))}
      </div>
      <label
        className="reader-upload-attachment"
        role="button"
        tabIndex={busy ? -1 : 0}
        aria-disabled={busy}
        onKeyDown={(event) => {
          if (!busy && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            event.currentTarget
              .querySelector<HTMLInputElement>("input")
              ?.click();
          }
        }}
      >
        <Upload size={16} />
        添加 PDF 原文
        <input
          type="file"
          accept=".pdf,application/pdf"
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onUpload(file);
            event.target.value = "";
          }}
        />
      </label>
      <h2 className="reader-related-heading">相关资料</h2>
      {project && (
        <div className="reader-project-context">
          <Folder size={15} />
          {project.name}
        </div>
      )}
      <div className="reader-related-list">
        {related.length ? (
          related.map((item) => (
            <button key={item.id} onClick={() => onOpen(item)}>
              <FileText size={17} />
              <span>
                <strong>{item.title}</strong>
                <small>
                  {kindLabels[item.kind]} ·{" "}
                  {item.projectId === doc.projectId && doc.projectId
                    ? "同一项目"
                    : "共同标签"}
                </small>
              </span>
              <ArrowRight size={15} />
            </button>
          ))
        ) : (
          <div className="reader-panel-empty">
            <Folder size={25} strokeWidth={1.3} />
            <strong>让相关的资料相遇</strong>
            <p>为文献设置项目或标签，相关内容会在这里汇集。</p>
          </div>
        )}
      </div>
    </div>
  );
}
