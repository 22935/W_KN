import {
  ArrowUpRight,
  CalendarDays,
  Check,
  Circle,
  Clock3,
  FileText,
  Flag,
  Folder,
  Pencil,
  Trash2,
} from "lucide-react";
import type { State, WorkItem } from "../types";
import { dateLabel, localDateKey } from "../lib/work-items.mjs";
export default function TaskRow({
  item,
  state,
  today,
  busy,
  onToggle,
  onEdit,
  onDelete,
  onOpen,
}: {
  item: WorkItem;
  state: State;
  today: string;
  busy: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onOpen: () => void;
}) {
  const done = item.status === "done";
  const overdue = !done && item.scheduledDate && item.scheduledDate < today;
  const project = state.projects.find(
    (project) => project.id === item.projectId,
  );
  const doc = state.documents.find((doc) => doc.id === item.documentId);
  return (
    <article
      className={
        "planner-task-row " +
        (done ? "is-done " : "") +
        (item.status === "doing" ? "is-doing" : "")
      }
      data-task-id={item.id}
    >
      <button
        className="planner-check"
        role="checkbox"
        aria-checked={done}
        aria-label={(done ? "重新打开任务：" : "完成任务：") + item.title}
        disabled={busy}
        onClick={onToggle}
      >
        {done ? <Check size={15} /> : <Circle size={20} strokeWidth={1.3} />}
      </button>
      <div className="planner-task-content">
        <div className="planner-task-title">
          <button onClick={onEdit} disabled={busy}>
            {item.title}
          </button>
          {item.status === "doing" && (
            <span className="planner-doing-label">
              <span />
              进行中
            </span>
          )}
        </div>
        {item.notes && <p className="planner-task-notes">{item.notes}</p>}
        <div className="planner-task-meta">
          <span className={"planner-priority priority-" + item.priority}>
            <Flag size={11} />
            {item.priority === "high"
              ? "优先处理"
              : item.priority === "low"
                ? "慢慢推进"
                : "普通"}
          </span>
          <span className={overdue ? "planner-overdue" : ""}>
            <CalendarDays size={12} />
            {done && item.completedAt
              ? dateLabel(localDateKey(new Date(item.completedAt)), today) +
                "完成"
              : (overdue ? "逾期 · " : "") +
                dateLabel(item.scheduledDate, today)}
          </span>
          {item.scheduledTime && (
            <span>
              <Clock3 size={11} />
              {item.scheduledTime}
            </span>
          )}
          {project && (
            <span>
              <Folder size={12} />
              {project.name}
            </span>
          )}
          {doc && (
            <button
              className="planner-doc-link"
              aria-label={"打开关联内容：" + doc.title}
              onClick={onOpen}
            >
              <FileText size={12} />
              {doc.title}
              <ArrowUpRight size={11} />
            </button>
          )}
        </div>
      </div>
      <div className="planner-row-actions">
        <button
          className="icon-button"
          aria-label={"编辑任务：" + item.title}
          disabled={busy}
          onClick={onEdit}
        >
          <Pencil size={15} />
        </button>
        <button
          className="icon-button"
          aria-label={"删除任务：" + item.title}
          disabled={busy}
          onClick={onDelete}
        >
          <Trash2 size={14} />
        </button>
      </div>
    </article>
  );
}
