import { useEffect, useState } from "react";
import {
  ArrowRight,
  CalendarDays,
  Check,
  ChevronRight,
  CircleCheck,
  ClipboardList,
  Clock3,
  Flag,
  Folder,
  Inbox,
  Plus,
  Search,
  Undo2,
  X,
} from "lucide-react";
import type { ViewProps, WorkItem } from "../types";
import { api, ApiError, errorText } from "../api";
import { Button, Empty } from "../components/Shared";
import { ContourLines } from "../components/WorkspaceArtwork";
import {
  calendarDays,
  dateLabel,
  filterWorkItems,
  getPlannerData,
  localDateKey,
  type TaskScope,
} from "../lib/work-items.mjs";
import TaskDialog, { newWorkDraft } from "../planner/TaskDialog";
import TaskRow from "../planner/TaskRow";
import WeekAgenda from "../planner/WeekAgenda";
import { useWorkItems, type WorkDraft } from "../planner/useWorkItems";
import "../planner/planner.css";

const monday = (day: string) => {
  const date = new Date(day + "T12:00:00");
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return localDateKey(date);
};
const scopes: { key: TaskScope; label: string }[] = [
  { key: "today", label: "今天" },
  { key: "upcoming", label: "未来七天" },
  { key: "inbox", label: "未安排" },
  { key: "all", label: "全部待办" },
  { key: "done", label: "已完成" },
];

export default function TaskPlanner({
  state,
  reload,
  notify,
  open,
  setDirty,
}: ViewProps & { setDirty: (value: boolean) => void }) {
  const { items, busy, save, remove } = useWorkItems({ state, reload, notify });
  const [today, setToday] = useState(localDateKey);
  const [scope, setScope] = useState<TaskScope>("today");
  const [query, setQuery] = useState("");
  const [projectId, setProjectId] = useState("all");
  const [quick, setQuick] = useState("");
  const [quickDate, setQuickDate] = useState<string | null>(today);
  const [quickError, setQuickError] = useState("");
  const [draft, setDraft] = useState<WorkDraft | null>(null);
  const [dialogDirty, setDialogDirty] = useState(false);
  const [selectedDay, setSelectedDay] = useState(today);
  const [weekStart, setWeekStart] = useState(monday(today));
  const [undo, setUndo] = useState<WorkItem | null>(null);
  const [actionError, setActionError] = useState("");
  const [limit, setLimit] = useState(30);
  useEffect(() => {
    const tick = () => setToday(localDateKey());
    const timer = window.setInterval(tick, 60000);
    window.addEventListener("focus", tick);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", tick);
    };
  }, []);
  useEffect(
    () => setDirty(Boolean(quick.trim()) || dialogDirty || busy),
    [quick, dialogDirty, busy, setDirty],
  );
  const data = getPlannerData(items, today);
  const visible = filterWorkItems(items, {
    scope,
    today,
    date: selectedDay,
    query,
    projectId,
  });
  const chooseScope = (next: TaskScope) => {
    setScope(next);
    setLimit(30);
    setActionError("");
    setQuickDate(
      next === "inbox" || next === "all" || next === "done"
        ? null
        : next === "date"
          ? selectedDay
          : today,
    );
  };
  const edit = (value: WorkDraft) => {
    setDraft(value);
    setDialogDirty(false);
  };
  const closeDialog = () => {
    setDraft(null);
    setDialogDirty(false);
  };
  const handleActionError = async (cause: unknown) => {
    setActionError(errorText(cause));
    if (cause instanceof ApiError && [404, 409].includes(cause.status)) {
      try {
        await reload();
      } catch {
        /* Original record remains visible. */
      }
    }
  };
  const toggle = async (item: WorkItem) => {
    setActionError("");
    try {
      const saved = await save({
        ...item,
        status: item.status === "done" ? "todo" : "done",
      });
      setUndo(saved.status === "done" ? saved : null);
      notify(saved.status === "done" ? "又完成了一件事" : "任务已重新打开");
    } catch (cause) {
      await handleActionError(cause);
    }
  };
  const deleteItem = async (item: WorkItem) => {
    if (!confirm("删除任务“" + item.title + "”？关联内容会保留。")) return;
    try {
      await remove(item);
      setUndo(null);
      setActionError("");
      notify("任务已删除");
    } catch (cause) {
      await handleActionError(cause);
    }
  };
  const groups = new Map<string, WorkItem[]>();
  for (const item of visible.slice(0, limit)) {
    const key =
      scope === "done"
        ? "已完成的安排"
        : !item.scheduledDate
          ? "未安排"
          : item.scheduledDate < today
            ? "逾期 · 需要重新安排"
            : dateLabel(item.scheduledDate, today);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item);
  }
  const scopeCount = (key: TaskScope) =>
    key === "today"
      ? data.today.length + data.overdue.length
      : key === "all"
        ? data.active.length
        : key === "date"
          ? visible.length
          : data[key].length;
  const selectedDateLabel = new Date(today + "T12:00:00").toLocaleDateString(
    "zh-CN",
    { month: "long", day: "numeric", weekday: "long" },
  );
  return (
    <div className="planner-workspace">
      <header className="planner-intro">
        <div>
          <p className="eyebrow">A LITTLE ORDER, A LITTLE ROOM</p>
          <h1>
            任务与安排<span>。</span>
          </h1>
          <p>把想做的事记下来，为重要的事留出时间。</p>
        </div>
        <Button
          disabled={busy}
          onClick={() =>
            edit(
              newWorkDraft(
                scope === "inbox"
                  ? null
                  : scope === "date"
                    ? selectedDay
                    : today,
              ),
            )
          }
        >
          <Plus size={17} />
          新建任务
        </Button>
      </header>
      <section className="planner-focus" aria-label="今天的任务概览">
        <ContourLines className="planner-focus-art" />
        <div className="planner-focus-copy">
          <p>
            <span className="status-dot" />
            {selectedDateLabel}
          </p>
          <h2>一步一步，把想法变成进展。</h2>
          <span>
            {data.today.length
              ? "今天有 " + data.today.length + " 件事，按自己的节奏推进。"
              : "今天还没有安排，留一点空间给新的计划。"}
          </span>
        </div>
        <div className="planner-focus-stats">
          <button onClick={() => chooseScope("today")}>
            <span>
              <CalendarDays size={16} />
              今日待办
            </span>
            <strong>
              {data.today.length}
              <small>项</small>
            </strong>
          </button>
          <button
            className={data.overdue.length ? "has-overdue" : ""}
            onClick={() => chooseScope("today")}
          >
            <span>
              <Clock3 size={16} />
              待重新安排
            </span>
            <strong>
              {data.overdue.length}
              <small>项</small>
            </strong>
          </button>
          <button onClick={() => chooseScope("done")}>
            <span>
              <CircleCheck size={16} />
              已完成
            </span>
            <strong>
              {data.done.length}
              <small>项</small>
            </strong>
          </button>
        </div>
      </section>
      <div className="planner-layout">
        <section className="planner-list-panel" aria-label="任务列表">
          <div className="planner-list-heading">
            <div>
              <ClipboardList size={19} />
              <h2>把事情理清楚</h2>
            </div>
            <span>SMALL STEPS, REAL PROGRESS</span>
          </div>
          <div className="planner-scopes" role="group" aria-label="任务范围">
            {scopes.map(({ key, label }) => (
              <button
                key={key}
                aria-pressed={scope === key}
                onClick={() => chooseScope(key)}
              >
                {label}
                <span>{scopeCount(key)}</span>
              </button>
            ))}
          </div>
          <form
            className="planner-quick-add"
            aria-label="快速添加任务"
            onSubmit={async (event) => {
              event.preventDefault();
              if (!quick.trim() || busy) return;
              setQuickError("");
              try {
                const saved = await save({
                  ...newWorkDraft(quickDate),
                  title: quick,
                  projectId: projectId === "all" ? null : projectId,
                });
                setQuick("");
                setUndo(null);
                if (
                  (scope === "today" &&
                    saved.scheduledDate &&
                    saved.scheduledDate > today) ||
                  scope === "done" ||
                  (scope === "inbox" && saved.scheduledDate)
                ) {
                  setScope(saved.scheduledDate ? "date" : "inbox");
                  if (saved.scheduledDate) setSelectedDay(saved.scheduledDate);
                }
                notify("任务已添加");
              } catch (cause) {
                setQuickError(errorText(cause));
              }
            }}
          >
            <Plus size={18} />
            <input
              aria-label="快速任务标题"
              maxLength={200}
              placeholder="记下一件要做的事，按 Enter 添加"
              value={quick}
              disabled={busy}
              onChange={(event) => setQuick(event.target.value)}
            />
            <label className="planner-quick-date">
              <CalendarDays size={15} />
              <span className="sr-only">快速任务日期</span>
              <input
                aria-label="快速任务日期"
                type="date"
                min="0001-01-01"
                max="9999-12-31"
                disabled={busy}
                value={quickDate || ""}
                onChange={(event) => setQuickDate(event.target.value || null)}
              />
            </label>
            <button
              type="submit"
              aria-label="添加快速任务"
              disabled={busy || !quick.trim()}
            >
              <ArrowRight size={18} />
            </button>
          </form>
          {quickError && (
            <p className="planner-inline-error" role="alert">
              {quickError}
            </p>
          )}
          <div className="planner-list-tools">
            <label className="planner-search">
              <Search size={15} />
              <input
                aria-label="搜索任务"
                placeholder="搜索任务或备注"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setLimit(30);
                }}
              />
              {query && (
                <button
                  className="icon-button"
                  aria-label="清空任务搜索"
                  onClick={() => setQuery("")}
                >
                  <X size={13} />
                </button>
              )}
            </label>
            <label className="planner-project-filter">
              <Folder size={14} />
              <span className="sr-only">筛选任务项目</span>
              <select
                aria-label="筛选任务项目"
                value={projectId}
                onChange={(event) => {
                  setProjectId(event.target.value);
                  setLimit(30);
                }}
              >
                <option value="all">全部项目</option>
                {state.projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {scope === "date" && (
            <div className="planner-date-filter">
              <CalendarDays size={14} />
              {dateLabel(selectedDay, today)}的任务
              <button
                className="text-link"
                onClick={() => chooseScope("today")}
              >
                回到今天
                <X size={12} />
              </button>
            </div>
          )}
          {actionError && (
            <p className="planner-inline-error" role="alert">
              {actionError}{" "}
              <button className="text-link" onClick={() => setActionError("")}>
                关闭
              </button>
            </p>
          )}
          {undo && (
            <div className="planner-undo" role="status">
              <Check size={15} />
              <span>已完成「{undo.title}」</span>
              <button disabled={busy} onClick={() => void toggle(undo)}>
                <Undo2 size={13} />
                撤销
              </button>
            </div>
          )}
          <div className="planner-task-groups">
            {[...groups].map(([label, group]) => (
              <section key={label} className="planner-task-group">
                <h3>
                  {label}
                  <span>{group.length}</span>
                </h3>
                {group.map((item) => (
                  <TaskRow
                    key={item.id}
                    item={item}
                    state={state}
                    today={today}
                    busy={busy}
                    onEdit={() => edit(item)}
                    onDelete={() => void deleteItem(item)}
                    onToggle={() => void toggle(item)}
                    onOpen={() => {
                      const doc = state.documents.find(
                        (doc) => doc.id === item.documentId,
                      );
                      if (doc) open(doc);
                    }}
                  />
                ))}
              </section>
            ))}
          </div>
          {!visible.length && (
            <Empty
              title={
                query || projectId !== "all"
                  ? "没有找到相关任务"
                  : scope === "done"
                    ? "完成的每一步，都会留在这里"
                    : scope === "inbox"
                      ? "想做的事，先记下来"
                      : "此刻，留一点从容"
              }
              text={
                query || projectId !== "all"
                  ? "试试其他关键词，或清空当前筛选。"
                  : "可以添加一件小事，也可以先给自己留点空间。"
              }
              action={
                query || projectId !== "all" ? (
                  <button
                    className="text-link"
                    onClick={() => {
                      setQuery("");
                      setProjectId("all");
                    }}
                  >
                    清空筛选
                    <X size={13} />
                  </button>
                ) : (
                  <button
                    className="text-link"
                    disabled={busy}
                    onClick={() =>
                      edit(
                        newWorkDraft(
                          scope === "inbox"
                            ? null
                            : scope === "date"
                              ? selectedDay
                              : today,
                        ),
                      )
                    }
                  >
                    添加一个任务
                    <Plus size={14} />
                  </button>
                )
              }
            />
          )}
          {visible.length > limit && (
            <button
              className="planner-show-more"
              onClick={() => setLimit((value) => value + 30)}
            >
              显示更多任务
              <ChevronRight size={14} />
            </button>
          )}
          <div className="planner-list-footer">
            <span className="tiny-status-dot" />
            {visible.length} 项{scope === "done" ? "已完成" : "待推进"}
            <span>保存在本机 · 随完整备份保留</span>
          </div>
        </section>
        <WeekAgenda
          items={items}
          today={today}
          start={weekStart}
          selected={selectedDay}
          onSelect={(date) => {
            setSelectedDay(date);
            setScope("date");
            setQuickDate(date);
            setLimit(30);
          }}
          onMove={(days) => {
            const date = new Date(weekStart + "T12:00:00");
            date.setDate(date.getDate() + days);
            const next = localDateKey(date);
            setWeekStart(next);
            setSelectedDay(next);
            setScope("date");
            setQuickDate(next);
            setLimit(30);
          }}
          onReset={() => {
            setWeekStart(monday(today));
            setSelectedDay(today);
            chooseScope("today");
          }}
          onEdit={edit}
          onNew={() => edit(newWorkDraft(selectedDay))}
        />
      </div>
      {draft && (
        <TaskDialog
          initial={draft}
          state={state}
          onDirty={setDialogDirty}
          onClose={closeDialog}
          onSave={async (value) => {
            const saved = await save(value);
            setUndo(null);
            notify("任务安排已保存");
            return saved;
          }}
        />
      )}
    </div>
  );
}
