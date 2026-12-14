import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Plus,
} from "lucide-react";
import type { WorkItem } from "../types";
import {
  calendarDays,
  dateLabel,
  filterWorkItems,
} from "../lib/work-items.mjs";
export default function WeekAgenda({
  items,
  today,
  start,
  selected,
  onSelect,
  onMove,
  onReset,
  onEdit,
  onNew,
}: {
  items: WorkItem[];
  today: string;
  start: string;
  selected: string;
  onSelect: (date: string) => void;
  onMove: (days: number) => void;
  onReset: () => void;
  onEdit: (item: WorkItem) => void;
  onNew: () => void;
}) {
  const days = calendarDays(start);
  const tasks = filterWorkItems(items, {
    scope: "date",
    date: selected,
    today,
  });
  const completed = items.filter(
    (item) => item.scheduledDate === selected && item.status === "done",
  ).length;
  const weekdays = ["日", "一", "二", "三", "四", "五", "六"];
  return (
    <aside className="planner-agenda">
      <div className="planner-agenda-heading">
        <span>
          <CalendarDays size={17} />
          一周安排
        </span>
        <button className="text-link" onClick={onReset}>
          回到本周
        </button>
      </div>
      <div className="planner-week-heading">
        <button
          className="icon-button"
          aria-label="上一周安排"
          onClick={() => onMove(-7)}
        >
          <ChevronLeft size={17} />
        </button>
        <strong>
          {dateLabel(start, "")} — {dateLabel(days[6], "")}
        </strong>
        <button
          className="icon-button"
          aria-label="下一周安排"
          onClick={() => onMove(7)}
        >
          <ChevronRight size={17} />
        </button>
      </div>
      <div className="planner-week-days" role="group" aria-label="一周日期">
        {days.map((day) => {
          const count = items.filter(
            (item) => item.scheduledDate === day && item.status !== "done",
          ).length;
          return (
            <button
              key={day}
              aria-label={"查看 " + day + " 的安排"}
              aria-pressed={selected === day}
              className={
                (day === today ? "is-today " : "") +
                (day === selected ? "is-selected" : "")
              }
              onClick={() => onSelect(day)}
            >
              <small>{weekdays[new Date(day + "T12:00:00").getDay()]}</small>
              <strong>{Number(day.slice(-2))}</strong>
              <span>{count ? <i /> : <b />}</span>
            </button>
          );
        })}
      </div>
      <div className="planner-day-heading">
        <div>
          <p className="eyebrow">
            {selected === today
              ? "MAKE ROOM FOR WHAT MATTERS"
              : "A LITTLE SPACE FOR YOUR PLAN"}
          </p>
          <h3>{dateLabel(selected, today)}的安排</h3>
        </div>
        <button
          className="icon-button"
          aria-label={"为 " + selected + " 添加任务"}
          onClick={onNew}
        >
          <Plus size={18} />
        </button>
      </div>
      <p className="planner-agenda-count">
        {tasks.length} 项待推进
        {completed > 0 && <span> · 已完成 {completed} 项</span>}
      </p>
      <div className="planner-day-list">
        {tasks.slice(0, 6).map((item) => (
          <button key={item.id} onClick={() => onEdit(item)}>
            <span
              className={
                "agenda-time " + (item.scheduledTime ? "has-time" : "")
              }
            >
              {item.scheduledTime || "当天"}
            </span>
            <span>
              <strong>{item.title}</strong>
              <small>
                {item.status === "doing"
                  ? "进行中"
                  : item.priority === "high"
                    ? "优先处理"
                    : "待办"}
              </small>
            </span>
          </button>
        ))}
        {tasks.length > 6 && (
          <p className="planner-extra-count">
            另有 {tasks.length - 6} 项，点击日期在列表查看
          </p>
        )}
        {!tasks.length && (
          <div className="planner-day-empty">
            <Check size={24} strokeWidth={1.2} />
            <p>给这一天，留一点从容。</p>
            <button className="text-link" onClick={onNew}>
              安排一件事
              <Plus size={13} />
            </button>
          </div>
        )}
      </div>
      <div className="planner-agenda-note">
        <span>慢慢来，也是在向前。</span>
        <p>把重要的事放进日程，把注意力留给当下。</p>
        <i />
      </div>
    </aside>
  );
}
