import { useRef, useState } from "react";
import { CalendarDays, Copy, Save, X } from "lucide-react";
import type { State, WorkItem } from "../types";
import { api, ApiError, errorText } from "../api";
import { Button, Modal } from "../components/Shared";
import type { WorkDraft } from "./useWorkItems";

export function newWorkDraft(date: string | null = null): WorkDraft {
  return {
    title: "",
    notes: "",
    scheduledDate: date,
    scheduledTime: null,
    priority: "normal",
    status: "todo",
    projectId: null,
    documentId: null,
  };
}
export default function TaskDialog({
  initial,
  state,
  onSave,
  onClose,
  onDirty,
}: {
  initial: WorkDraft;
  state: State;
  onSave: (draft: WorkDraft) => Promise<WorkItem>;
  onClose: () => void;
  onDirty: (value: boolean) => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState("");
  const [latest, setLatest] = useState<WorkItem | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [changed, setChanged] = useState(false);
  const update = (changes: Partial<WorkDraft>) => {
    setDraft((current) => ({ ...current, ...changes }));
    setChanged(true);
    onDirty(true);
    setError("");
  };
  const close = () => {
    if (lock.current) return;
    if (changed && !confirm("放弃这次尚未保存的任务修改？")) return;
    onClose();
  };
  const save = async (copy = false) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await onSave({
        ...draft,
        ...(copy ? { id: undefined, version: undefined } : {}),
      });
      onDirty(false);
      onClose();
    } catch (cause) {
      setError(errorText(cause));
      if (cause instanceof ApiError && cause.status === 409 && draft.id) {
        try {
          setLatest(await api<WorkItem>("/v1/work-items/" + draft.id));
        } catch {
          setError(
            "任务已在其他地方修改或删除；当前输入仍保留，可复制内容后重新添加。",
          );
        }
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return (
    <Modal
      label={initial.id ? "编辑任务" : "新建任务"}
      onClose={close}
      className="planner-task-modal"
    >
      <div className="dialog-heading">
        <div>
          <p className="eyebrow">ONE STEP AT A TIME</p>
          <h2>{initial.id ? "把安排，再理一理" : "为一件事，留一点时间"}</h2>
          <p>记下要做的事，再按自己的节奏推进。</p>
        </div>
        <button
          className="icon-button"
          aria-label="关闭任务编辑"
          disabled={busy}
          onClick={close}
        >
          <X size={20} />
        </button>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <fieldset disabled={busy} className="planner-form-fields">
          <label>
            任务标题
            <input
              aria-label="任务标题"
              required
              autoFocus
              maxLength={200}
              value={draft.title}
              onChange={(event) => update({ title: event.target.value })}
              placeholder="例如：读完论文的方法章节"
            />
          </label>
          <label>
            任务备注
            <textarea
              aria-label="任务备注"
              maxLength={10000}
              rows={4}
              value={draft.notes}
              onChange={(event) => update({ notes: event.target.value })}
              placeholder="目标、要点，或下一步想做什么…"
            />
          </label>
          <div className="planner-form-grid">
            <label>
              安排日期
              <input
                aria-label="安排日期"
                type="date"
                min="0001-01-01"
                max="9999-12-31"
                value={draft.scheduledDate || ""}
                onChange={(event) =>
                  update({
                    scheduledDate: event.target.value || null,
                    ...(!event.target.value ? { scheduledTime: null } : {}),
                  })
                }
              />
            </label>
            <label>
              安排时间 <span className="planner-optional">可选</span>
              <input
                aria-label="安排时间"
                type="time"
                disabled={!draft.scheduledDate}
                value={draft.scheduledTime || ""}
                onChange={(event) =>
                  update({ scheduledTime: event.target.value || null })
                }
              />
            </label>
            <label>
              优先级
              <select
                aria-label="任务优先级"
                value={draft.priority}
                onChange={(event) =>
                  update({
                    priority: event.target.value as WorkItem["priority"],
                  })
                }
              >
                <option value="normal">普通</option>
                <option value="high">优先处理</option>
                <option value="low">慢慢推进</option>
              </select>
            </label>
            <label>
              任务状态
              <select
                aria-label="任务状态"
                value={draft.status}
                onChange={(event) =>
                  update({ status: event.target.value as WorkItem["status"] })
                }
              >
                <option value="todo">待办</option>
                <option value="doing">进行中</option>
                <option value="done">已完成</option>
              </select>
            </label>
            <label>
              关联项目
              <select
                aria-label="关联项目"
                value={draft.projectId || ""}
                onChange={(event) =>
                  update({ projectId: event.target.value || null })
                }
              >
                <option value="">不关联项目</option>
                {state.projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              关联内容
              <select
                aria-label="关联内容"
                value={draft.documentId || ""}
                onChange={(event) =>
                  update({ documentId: event.target.value || null })
                }
              >
                <option value="">不关联内容</option>
                {state.documents.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.title}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="planner-form-hint">
            <CalendarDays size={14} />
            日期和时间用于安排，不会自动发送提醒。
          </p>
        </fieldset>
        {error && (
          <p className="planner-inline-error" role="alert">
            {error}
          </p>
        )}
        {latest && (
          <section
            className="planner-conflict"
            role="region"
            aria-label="任务版本冲突"
          >
            <strong>另一处已有新修改，当前输入已保留。</strong>
            <p>
              最新版本 v{latest.version}：{latest.title}
            </p>
            <div>
              <Button
                secondary
                disabled={busy}
                onClick={() => {
                  setDraft(latest);
                  setLatest(null);
                  setChanged(false);
                  onDirty(false);
                  setError("");
                }}
              >
                载入最新任务
              </Button>
              <Button secondary disabled={busy} onClick={() => save(true)}>
                <Copy size={14} />
                另存为新任务
              </Button>
            </div>
          </section>
        )}
        <div className="dialog-actions">
          <Button secondary disabled={busy} onClick={close}>
            取消
          </Button>
          <Button type="submit" disabled={busy || Boolean(latest)}>
            <Save size={15} />
            {busy ? "正在保存…" : "保存任务"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
