import { useEffect, useState } from "react";
import {
  ArrowDownWideNarrow,
  ArrowRight,
  BookOpen,
  FileText,
  Folder,
  FolderPlus,
  LayoutGrid,
  List,
  Network,
  SearchX,
  Trash2,
  X,
} from "lucide-react";
import { type ViewProps, kindLabels } from "../types";
import {
  Header,
  NewButton,
  Empty,
  SearchField,
  Button,
} from "../components/Shared";
import { api, errorText } from "../api";
import { relativeDate } from "../lib/workspace.mjs";
import { getReaderState } from "../lib/paper-reader.mjs";

export interface LibraryFilters {
  filter: string;
  project: string;
  month: boolean;
  search: string;
  sort: string;
  layout: "list" | "grid";
  scope: string;
}

export default function LibraryView({
  state,
  open,
  reload,
  notify,
  onNew,
  kind,
  filters,
  onFilters,
}: ViewProps & {
  onNew: (kind?: string) => void;
  kind?: "paper" | "diagram";
  filters?: LibraryFilters;
  onFilters?: (patch: Partial<LibraryFilters>) => void;
}) {
  const [newProject, setNewProject] = useState("");
  // 筛选状态由应用壳层持有并写入地址，刷新/后退/直达均可恢复。
  const search = filters?.search ?? "";
  const filter = filters?.filter ?? "all";
  const project = filters?.project ?? "all";
  const sort = filters?.sort ?? "updated";
  const monthOnly = filters?.month ?? false;
  const paperScope = filters?.scope ?? "all";
  const grid = filters?.layout ? filters.layout === "grid" : kind === "diagram";
  const patch = (value: Partial<LibraryFilters>) => onFilters?.(value);
  useEffect(() => {
    if (kind && filters && filters.filter !== kind) patch({ filter: kind });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);
  const currentMonth = new Date();
  const docs = state.documents
    .filter(
      (doc) =>
        (!kind || doc.kind === kind) &&
        (kind !== "paper" ||
          paperScope === "all" ||
          (paperScope === "favorites"
            ? getReaderState(doc.metadata).favorite
            : getReaderState(doc.metadata).readingStatus === paperScope)) &&
        (filter === "all" || doc.kind === filter) &&
        (project === "all" || doc.projectId === project) &&
        (!monthOnly ||
          (!doc.metadata.sample &&
            new Date(doc.updatedAt).getFullYear() ===
              currentMonth.getFullYear() &&
            new Date(doc.updatedAt).getMonth() === currentMonth.getMonth())) &&
        (doc.title + doc.tags.join(" ") + doc.description)
          .toLowerCase()
          .includes(search.toLowerCase()),
    )
    .sort((a, b) =>
      sort === "title"
        ? a.title.localeCompare(b.title, "zh-CN")
        : sort === "created"
          ? b.createdAt.localeCompare(a.createdAt)
          : b.updatedAt.localeCompare(a.updatedAt),
    );
  const icons = {
    article: FileText,
    note: FileText,
    paper: BookOpen,
    diagram: Network,
  };
  const typeTabs = kind
    ? [[kind, kindLabels[kind]]]
    : [
        ["all", "全部内容"],
        ["article", "文章"],
        ["note", "笔记"],
        ["paper", "阅读论文"],
        ["diagram", "图解"],
      ];
  const selectedProject = state.projects.find((item) => item.id === project);
  const title =
    kind === "paper"
      ? "论文阅读"
      : kind === "diagram"
        ? "图解"
        : selectedProject?.name || "内容库";
  const clearFilters = () => {
    patch({
      search: "",
      filter: "all",
      project: "all",
      month: false,
      scope: "all",
    });
  };

  return (
    <>
      <Header
        eyebrow={
          kind === "paper"
            ? "READ, QUESTION, UNDERSTAND"
            : kind === "diagram"
              ? "THINK IN DIAGRAMS"
              : "YOUR KNOWLEDGE, CONNECTED"
        }
        title={title}
        description={
          kind === "paper"
            ? "收藏原文、梳理脉络，让每一次阅读留下自己的理解。"
            : kind === "diagram"
              ? "用结构连接想法，让抽象的知识清晰可见。"
              : selectedProject?.description ||
                "文章、笔记、阅读资料与图解，让相关的思考在这里相遇。"
        }
      >
        <NewButton onClick={() => onNew(kind)}>
          {kind === "paper"
            ? "记录论文"
            : kind === "diagram"
              ? "新建图解"
              : "新建文章"}
        </NewButton>
      </Header>
      {kind === "paper" && (
        <div
          className="paper-library-scopes dashboard-filters"
          role="group"
          aria-label="文献阅读筛选"
        >
          {[
            ["all", "全部文献"],
            ["favorites", "我的收藏"],
            ["unread", "待读"],
            ["reading", "阅读中"],
            ["done", "已读完"],
          ].map(([value, label]) => (
            <button
              key={value}
              className={paperScope === value ? "active" : ""}
              aria-pressed={paperScope === value}
              onClick={() => patch({ scope: value })}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <div className="library-toolbar">
        <div className="tabs">
          {typeTabs.map(([id, label]) => (
            <button
              key={id}
              aria-pressed={filter === id || kind === id}
              className={filter === id || kind === id ? "active" : ""}
              onClick={() => patch({ filter: id })}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="library-view-actions">
          <SearchField
            value={search}
            onChange={(value) => patch({ search: value })}
            placeholder="筛选标题、标签与摘要"
          />
          <span className="view-toggle" role="group" aria-label="内容视图">
            <button
              className={"icon-button " + (!grid ? "active" : "")}
              aria-label="列表视图"
              aria-pressed={!grid}
              onClick={() => patch({ layout: "list" })}
            >
              <List size={18} />
            </button>
            <button
              className={"icon-button " + (grid ? "active" : "")}
              aria-label="网格视图"
              aria-pressed={grid}
              onClick={() => patch({ layout: "grid" })}
            >
              <LayoutGrid size={17} />
            </button>
          </span>
        </div>
      </div>
      <div className="library-layout">
        <aside className="project-rail">
          <h3>
            <Folder size={15} />
            项目合集<span>{state.projects.length}</span>
          </h3>
          <button
            className={project === "all" ? "active" : ""}
            onClick={() => patch({ project: "all" })}
          >
            <span>所有项目</span>
            <small>{state.documents.length}</small>
          </button>
          {state.projects.map((item) => (
            <div className="project-item" key={item.id}>
              <button
                title={item.description || item.name}
                className={project === item.id ? "active" : ""}
                onClick={() => patch({ project: item.id })}
              >
                <Folder size={14} />
                <span>{item.name}</span>
                <small>
                  {
                    state.documents.filter((doc) => doc.projectId === item.id)
                      .length
                  }
                </small>
              </button>
              <button
                className="icon-button project-delete"
                aria-label={"删除项目 " + item.name}
                onClick={async () => {
                  if (!confirm("移除这个空项目？有文档的项目会保留。")) return;
                  try {
                    await api("/v1/projects/" + item.id, "DELETE");
                    patch({ project: "all" });
                    await reload();
                  } catch (cause) {
                    notify(errorText(cause));
                  }
                }}
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              try {
                await api("/v1/projects", "POST", { name: newProject });
                setNewProject("");
                await reload();
                notify("项目已创建");
              } catch (cause) {
                notify(errorText(cause));
              }
            }}
          >
            <label className="sr-only" htmlFor="project-name">
              新项目名称
            </label>
            <input
              id="project-name"
              value={newProject}
              onChange={(event) => setNewProject(event.target.value)}
              placeholder="输入新项目名称"
              required
              maxLength={100}
            />
            <Button type="submit" secondary>
              <FolderPlus size={15} />
              创建项目
            </Button>
          </form>
          <p className="caption">
            按课题、课程或兴趣
            <br />
            为思考建立一条清晰的线索。
          </p>
        </aside>
        <section className="library-results" aria-label="内容列表">
          <div className="library-results-heading">
            <p>
              {selectedProject ? selectedProject.name + " · " : ""}
              <strong>{docs.length}</strong> 份内容
              {monthOnly && (
                <button
                  className="active-filter-chip"
                  aria-label="清除本月更新筛选"
                  onClick={() => patch({ month: false })}
                >
                  本月更新
                  <X size={12} />
                </button>
              )}
            </p>
            <label className="sort-select">
              <ArrowDownWideNarrow size={15} />
              <span className="sr-only">内容排序</span>
              <select
                value={sort}
                onChange={(event) => patch({ sort: event.target.value })}
              >
                <option value="updated">最近编辑</option>
                <option value="created">最近创建</option>
                <option value="title">标题排序</option>
              </select>
            </label>
          </div>
          {docs.length ? (
            grid ? (
              <div className="document-grid">
                {docs.map((doc) => {
                  const Icon = icons[doc.kind];
                  return (
                    <button
                      className="document-card"
                      key={doc.id}
                      onClick={() => open(doc)}
                    >
                      <div className={"card-art " + doc.kind}>
                        <Icon size={36} strokeWidth={1.1} />
                        <span>{doc.kind.toUpperCase()}</span>
                        {doc.kind === "diagram" && (
                          <div className="diagram-lines" />
                        )}
                      </div>
                      <div className="card-body">
                        <div className="card-meta">
                          <span className={"kind-badge kind-" + doc.kind}>
                            {kindLabels[doc.kind]}
                          </span>
                          <span>
                            {doc.status === "archived"
                              ? "已归档"
                              : doc.status === "ready"
                                ? "就绪"
                                : "草稿"}
                          </span>
                        </div>
                        <h3>{doc.title}</h3>
                        <p>
                          {doc.description ||
                            doc.tags.join(" · ") ||
                            "一份值得继续的思考。"}
                        </p>
                        <div className="card-footer">
                          <span>
                            {relativeDate(doc.updatedAt)} · v{doc.version}
                          </span>
                          <ArrowRight size={15} />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="library-list">
                <div className="library-list-header">
                  <span>内容</span>
                  <span>类型</span>
                  <span>状态</span>
                  <span>最近编辑</span>
                  <span />
                </div>
                {docs.map((doc) => {
                  const Icon = icons[doc.kind];
                  return (
                    <button
                      className="library-list-row"
                      key={doc.id}
                      onClick={() => open(doc)}
                    >
                      <span className="library-title-cell">
                        <span className={"list-file-icon kind-" + doc.kind}>
                          <Icon size={21} strokeWidth={1.5} />
                        </span>
                        <span>
                          <strong>
                            {doc.title}
                            {doc.metadata.sample && (
                              <small className="sample-label">示例</small>
                            )}
                          </strong>
                          <small>
                            {doc.description ||
                              doc.tags.join(" / ") ||
                              state.projects.find(
                                (item) => item.id === doc.projectId,
                              )?.name ||
                              "未填写摘要"}
                          </small>
                        </span>
                      </span>
                      <span className={"kind-badge kind-" + doc.kind}>
                        {kindLabels[doc.kind]}
                      </span>
                      <span className="library-status">
                        <span
                          className={
                            "status-dot " +
                            (doc.status === "draft" ? "unsaved" : "")
                          }
                        />
                        {doc.status === "archived"
                          ? "已归档"
                          : doc.status === "ready"
                            ? "就绪"
                            : "草稿"}
                        {doc.metadata.publicId && <small>已公开导出</small>}
                      </span>
                      <time dateTime={doc.updatedAt}>
                        {relativeDate(doc.updatedAt)}
                      </time>
                      <ArrowRight className="library-row-arrow" size={16} />
                    </button>
                  );
                })}
              </div>
            )
          ) : (
            <Empty
              title={
                state.documents.length
                  ? "没有符合条件的内容"
                  : "你的内容，从这里生长"
              }
              text={
                state.documents.length
                  ? "调整关键词或筛选条件，找回你想继续的思考。"
                  : "新建一篇文章、记录一份笔记，或收藏一篇论文。"
              }
              action={
                state.documents.length ? (
                  <button className="text-link" onClick={clearFilters}>
                    <SearchX size={16} />
                    清空筛选
                  </button>
                ) : (
                  <NewButton onClick={() => onNew(kind)} />
                )
              }
            />
          )}
          <p className="list-count">
            <span className="status-dot" />
            {docs.length} 份内容 · 保存在本地工作台
          </p>
        </section>
      </div>
    </>
  );
}
