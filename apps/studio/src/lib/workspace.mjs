const timestamp = (value) => {
  const result = new Date(value).getTime();
  return Number.isFinite(result) ? result : 0;
};
const newest = (items) =>
  [...items].sort((a, b) => timestamp(b.updatedAt) - timestamp(a.updatedAt));
const realDocuments = (state) =>
  state.documents.filter((doc) => !doc.metadata.sample);

export function getDashboardData(state, now = new Date()) {
  const documents = newest(realDocuments(state));
  const readyDocuments = documents.filter(
    (doc) =>
      ["article", "note"].includes(doc.kind) &&
      doc.status === "ready" &&
      !doc.metadata.publicId,
  );
  const pendingTasks = state.tasks.filter((task) => task.status === "pending");
  return {
    continuing: documents.find((doc) => doc.status !== "archived") || null,
    readyDocuments,
    pendingTasks,
    attentionCount: readyDocuments.length + pendingTasks.length,
    counts: {
      total: documents.length,
      exported: documents.filter((doc) => Boolean(doc.metadata.publicId))
        .length,
      projects: state.projects.length,
      monthUpdated: documents.filter((doc) => {
        const date = new Date(doc.updatedAt);
        return (
          date.getFullYear() === now.getFullYear() &&
          date.getMonth() === now.getMonth()
        );
      }).length,
    },
  };
}

export function getRecentItems(state, filter = "all") {
  if (filter === "project") {
    return newest(state.projects).map((project) => ({
      ...project,
      title: project.name,
      kind: "project",
      document: null,
      projectName: "",
      status: "",
    }));
  }
  return newest(realDocuments(state))
    .filter((doc) => filter === "all" || doc.kind === filter)
    .map((doc) => ({
      ...doc,
      document: doc,
      projectName:
        state.projects.find((project) => project.id === doc.projectId)?.name ||
        "",
    }));
}

export function relativeDate(value, now = new Date()) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "时间未知";
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const days = Math.round((today.getTime() - day.getTime()) / 86400000);
  const time = date.toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  if (days === 0) return `今天 ${time}`;
  if (days === 1) return `昨天 ${time}`;
  return date.toLocaleDateString("zh-CN", {
    month: "long",
    day: "numeric",
    ...(date.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
  });
}
