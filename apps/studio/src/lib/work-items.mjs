export function localDateKey(date = new Date()) {
  return (
    String(date.getFullYear()).padStart(4, "0") +
    "-" +
    String(date.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(date.getDate()).padStart(2, "0")
  );
}
export function calendarDays(start, count = 7) {
  const date = new Date(start + "T12:00:00");
  return Array.from({ length: count }, (_, index) => {
    const day = new Date(date);
    day.setDate(date.getDate() + index);
    return localDateKey(day);
  });
}
export function dateLabel(value, today = localDateKey()) {
  if (!value) return "未安排";
  if (value === today) return "今天";
  if (value === calendarDays(today, 2)[1]) return "明天";
  const date = new Date(value + "T12:00:00");
  return date.toLocaleDateString("zh-CN", {
    month: "numeric",
    day: "numeric",
    ...(value.slice(0, 4) !== today.slice(0, 4) ? { year: "numeric" } : {}),
  });
}
export function getPlannerData(items = [], today = localDateKey()) {
  const active = items.filter((item) => item.status !== "done");
  const end = calendarDays(today)[6];
  return {
    active,
    overdue: active.filter(
      (item) => item.scheduledDate && item.scheduledDate < today,
    ),
    today: active.filter((item) => item.scheduledDate === today),
    upcoming: active.filter(
      (item) => item.scheduledDate >= today && item.scheduledDate <= end,
    ),
    inbox: active.filter((item) => !item.scheduledDate),
    done: items.filter((item) => item.status === "done"),
  };
}
export function filterWorkItems(
  items,
  {
    scope = "today",
    today = localDateKey(),
    date = today,
    query = "",
    projectId = "all",
  } = {},
) {
  const data = getPlannerData(items, today);
  const pool =
    scope === "today"
      ? [...data.overdue, ...data.today]
      : scope === "upcoming"
        ? data.upcoming
        : scope === "inbox"
          ? data.inbox
          : scope === "done"
            ? data.done
            : scope === "date"
              ? data.active.filter((item) => item.scheduledDate === date)
              : data.active;
  const priority = { high: 0, normal: 1, low: 2 };
  const needle = query.trim().toLocaleLowerCase();
  return [...pool]
    .filter(
      (item) =>
        (projectId === "all" || item.projectId === projectId) &&
        (item.title + " " + item.notes).toLocaleLowerCase().includes(needle),
    )
    .sort((a, b) =>
      scope === "done"
        ? (b.completedAt || b.updatedAt).localeCompare(
            a.completedAt || a.updatedAt,
          )
        : (a.scheduledDate || "9999").localeCompare(
            b.scheduledDate || "9999",
          ) ||
          (a.scheduledTime || "99:99").localeCompare(
            b.scheduledTime || "99:99",
          ) ||
          priority[a.priority] - priority[b.priority] ||
          a.createdAt.localeCompare(b.createdAt) ||
          a.id.localeCompare(b.id),
    );
}
