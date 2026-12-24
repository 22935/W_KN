import { PenLine, Trash2 } from "lucide-react";
import type { PaperAnnotation } from "@yanshan/content";
import {
  ANNOTATION_COLOR_LABELS,
  ANNOTATION_KIND_LABELS,
  annotationSummary,
} from "../lib/pdf-annotation.mjs";

export default function ReaderAnnotations({
  annotations,
  busy,
  onLocate,
  onDelete,
}: {
  annotations: PaperAnnotation[];
  busy: boolean;
  onLocate: (annotation: PaperAnnotation) => void;
  onDelete: (annotation: PaperAnnotation) => void;
}) {
  const sorted = [...annotations].sort(
    (a, b) =>
      a.page - b.page || (a.createdAt || "").localeCompare(b.createdAt || ""),
  );
  return (
    <div className="reader-annotations-content">
      <div className="reader-notes-heading">
        <h2>
          页内批注 <span>{annotations.length}</span>
        </h2>
      </div>
      <p className="reader-panel-description">
        在原文页面上用画笔、高亮、框选、箭头或文字直接标注，松手即自动保存；重新打开文献会自动加载并回显。
      </p>
      {sorted.length ? (
        <div className="paper-annotation-list">
          {sorted.map((item) => (
            <article
              key={item.id}
              className={"paper-annotation-card annotation-" + item.color}
              data-kind={item.kind}
              data-card-id={item.id}
            >
              <button
                className="paper-annotation-open"
                title="回到原文位置"
                onClick={() => onLocate(item)}
              >
                <span
                  className={"annotation-color-dot color-" + item.color}
                  aria-hidden="true"
                />
                <span>
                  <strong>{ANNOTATION_KIND_LABELS[item.kind] || item.kind}</strong>
                  <small>
                    第 {item.page} 页 ·{" "}
                    {ANNOTATION_COLOR_LABELS[item.color] || item.color}
                  </small>
                  {item.text.trim() && <em>{item.text.trim()}</em>}
                </span>
              </button>
              <button
                className="icon-button"
                aria-label={"删除批注：" + annotationSummary(item)}
                title="删除批注"
                disabled={busy}
                onClick={() => onDelete(item)}
              >
                <Trash2 size={14} />
              </button>
            </article>
          ))}
        </div>
      ) : (
        <div className="paper-no-notes">
          <PenLine size={25} strokeWidth={1.3} />
          <strong>在原文上留下痕迹</strong>
          <p>
            在页面上方的批注工具条选择画笔、高亮、框选、箭头或文字，拖动绘制后自动保存，下次打开会继续显示。
          </p>
        </div>
      )}
    </div>
  );
}
