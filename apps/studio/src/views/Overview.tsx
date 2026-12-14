import { useState } from "react";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  CircleAlert,
  CircleCheck,
  FilePenLine,
  FileText,
  Folder,
  MoreHorizontal,
  Network,
  Play,
  Plus,
  SquarePen,
  X,
} from "lucide-react";
import type { ContentDocument, ViewProps } from "../types";
import { kindLabels } from "../types";
import { Button, Empty, Modal } from "../components/Shared";
import { ContourLines } from "../components/WorkspaceArtwork";
import {
  getDashboardData,
  getRecentItems,
  relativeDate,
} from "../lib/workspace.mjs";
import { getPlannerData } from "../lib/work-items.mjs";

const icons = {
  article: FileText,
  note: SquarePen,
  paper: BookOpen,
  diagram: Network,
  project: Folder,
};
const filters = [
  ["all", "全部"],
  ["article", "文章"],
  ["note", "笔记"],
  ["paper", "阅读论文"],
  ["diagram", "图解"],
  ["project", "项目"],
];

export default function Overview({
  state,
  open,
  onNew,
  navigate,
  openProject,
  openMonth,
}: ViewProps & {
  onNew: () => void;
  navigate: (view: string) => void;
  openProject: (id: string) => void;
  openMonth: () => void;
}) {
  const [filter, setFilter] = useState("all");
  const [details, setDetails] = useState<ContentDocument | null>(null);
  const dashboard = getDashboardData(state);
  const continuing = dashboard.continuing;
  const plan = getPlannerData(state.workItems || []);
  const project = state.projects.find(
    (item) => item.id === continuing?.projectId,
  );
  const recent = getRecentItems(state, filter).slice(0, 5);
  const date = new Date().toLocaleDateString("zh-CN", {
    month: "long",
    day: "numeric",
    weekday: "long",
  });
  const metrics = [
    {
      label: "总内容数",
      value: dashboard.counts.total,
      note: "思考的每一份积累",
      icon: FileText,
      run: () => navigate("library"),
    },
    {
      label: "已公开导出",
      value: dashboard.counts.exported,
      note: "线上状态在发布中心核对",
      icon: CircleCheck,
      run: () => navigate("publish"),
    },
    {
      label: "项目合集",
      value: dashboard.counts.projects,
      note: "让相关的思考相遇",
      icon: Folder,
      run: () => openProject("all"),
    },
    {
      label: "本月更新",
      value: dashboard.counts.monthUpdated,
      note: "本月最后更新的内容",
      icon: CalendarDays,
      run: openMonth,
    },
  ];

  return (
    <div className="dashboard">
      <section className="overview-intro dashboard-intro">
        <div>
          <p className="dashboard-date">
            <span />
            {date}
            <span className="date-divider">/</span>你的私人研究空间
          </p>
          <h1>
            你好，研究者<span className="greeting-comma">。</span>
          </h1>
          <p className="dashboard-subtitle">在砚山，继续你的思考与创作</p>
          <span className="intro-rule" />
        </div>
        <p className="intro-aside">
          思有所归
          <br />
          <span>写有所成</span>
        </p>
      </section>

      <section
        className="dashboard-panel continue-panel"
        aria-labelledby="continue-title"
      >
        <div className="dashboard-section-heading">
          <h2 id="continue-title">继续任务</h2>
          <span className="section-annotation">PICK UP WHERE YOU LEFT OFF</span>
        </div>
        <ContourLines className="continue-contours" />
        {continuing ? (
          <div className="continue-content">
            <button
              className={"document-thumbnail kind-" + continuing.kind}
              aria-label={"继续编辑：" + continuing.title}
              onClick={() => open(continuing)}
            >
              <span className="thumbnail-page">
                <span className="thumbnail-page-title">
                  {continuing.title.slice(0, 12)}
                </span>
                <i />
                <i />
                <i />
                <i />
                <i />
                <i />
              </span>
              <span className="thumbnail-status">
                <span className="status-dot" />
                {continuing.status === "ready" ? "已就绪" : "草稿"}
              </span>
            </button>
            <div className="continue-info">
              <button
                className="continue-title"
                onClick={() => open(continuing)}
              >
                {continuing.title}
              </button>
              <div className="continue-meta">
                <span>
                  <Folder size={15} />
                  {project?.name || "未归入项目"}
                </span>
                <i />
                最近编辑：{relativeDate(continuing.updatedAt)}
              </div>
              <p className="continue-description">
                {continuing.description || "每一份尚未完成的思考，都值得继续。"}
              </p>
              <div className="continue-actions">
                <button onClick={() => open(continuing)}>
                  <SquarePen size={15} />
                  继续编辑
                </button>
                <span />
                <button onClick={() => setDetails(continuing)}>
                  <FileText size={15} />
                  查看详情
                </button>
                {project && (
                  <>
                    <span />
                    <button onClick={() => openProject(project.id)}>
                      <Folder size={15} />
                      打开项目
                    </button>
                  </>
                )}
              </div>
            </div>
            <Button
              className="continue-primary"
              onClick={() => open(continuing)}
            >
              <Play size={16} fill="currentColor" />
              继续编辑
              <ArrowRight size={17} />
            </Button>
          </div>
        ) : (
          <div className="continue-empty">
            <span className="empty-document">
              <FilePenLine size={34} strokeWidth={1.3} />
            </span>
            <div>
              <h3>新的思考，从这里开始</h3>
              <p>写一篇笔记，读一篇论文，让灵感有迹可循。</p>
            </div>
            <Button onClick={onNew}>
              <Plus size={17} />
              开始创作
              <ArrowRight size={17} />
            </Button>
          </div>
        )}
      </section>

      <button
        className="dashboard-plan-strip"
        onClick={() => navigate("planner")}
      >
        <span>
          <CalendarDays size={18} />
          <strong>今天的安排</strong>
        </span>
        <p>
          {plan.today.length
            ? plan.today.length + " 项待推进，先做一件重要的事。"
            : "还没有安排，给今天留一点从容。"}
        </p>
        {!!plan.overdue.length && (
          <small>{plan.overdue.length} 项待重新安排</small>
        )}
        <ArrowRight size={16} />
      </button>
      <div className="dashboard-main-grid">
        <section
          className="dashboard-panel recent-panel"
          aria-labelledby="recent-title"
        >
          <div className="dashboard-section-heading">
            <h2 id="recent-title">最近内容</h2>
            <button className="text-link" onClick={() => navigate("library")}>
              全部
              <ArrowRight size={15} />
            </button>
          </div>
          <div
            className="dashboard-filters"
            role="group"
            aria-label="最近内容类型"
          >
            {filters.map(([id, label]) => (
              <button
                key={id}
                aria-pressed={filter === id}
                className={filter === id ? "active" : ""}
                onClick={() => setFilter(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="recent-list">
            {recent.length ? (
              recent.map((item) => {
                const Icon = icons[item.kind];
                return (
                  <article className="recent-item" key={item.kind + item.id}>
                    <button
                      className="recent-open"
                      onClick={() =>
                        item.document
                          ? open(item.document)
                          : openProject(item.id)
                      }
                    >
                      <span className={"recent-icon kind-" + item.kind}>
                        <Icon size={20} strokeWidth={1.6} />
                      </span>
                      <span className="recent-item-title">{item.title}</span>
                    </button>
                    <span className={"kind-badge kind-" + item.kind}>
                      {item.kind === "project" ? "项目" : kindLabels[item.kind]}
                    </span>
                    <time dateTime={item.updatedAt}>
                      {relativeDate(item.updatedAt)}
                    </time>
                    <button
                      className="icon-button recent-more"
                      aria-label={"查看详情：" + item.title}
                      onClick={() =>
                        item.document
                          ? setDetails(item.document)
                          : openProject(item.id)
                      }
                    >
                      <MoreHorizontal size={19} />
                    </button>
                  </article>
                );
              })
            ) : (
              <Empty
                title={
                  filter === "project" ? "还没有项目合集" : "这里还没有相关内容"
                }
                text={
                  filter === "project"
                    ? "在内容库创建项目，将相关的资料与思考放在一起。"
                    : "从一篇新的记录开始，慢慢积累你的知识。"
                }
                action={
                  <button
                    className="text-link"
                    onClick={
                      filter === "project" ? () => navigate("library") : onNew
                    }
                  >
                    {filter === "project" ? "前往内容库" : "新建内容"}
                    <ArrowRight size={15} />
                  </button>
                }
              />
            )}
          </div>
          <div className="panel-footnote">
            <span className="tiny-status-dot" />
            按最近编辑排序<span>内容与资源保存在本机</span>
          </div>
        </section>

        <section
          className="dashboard-panel attention-panel"
          aria-labelledby="attention-title"
        >
          <div className="dashboard-section-heading">
            <h2 id="attention-title">待处理</h2>
            <button
              className="text-link"
              onClick={() =>
                navigate(
                  dashboard.pendingTasks.length &&
                    !dashboard.readyDocuments.length
                    ? "ai"
                    : "publish",
                )
              }
            >
              查看
              <ArrowRight size={15} />
            </button>
          </div>
          <div
            className={
              "attention-content " +
              (dashboard.attentionCount ? "has-attention" : "")
            }
          >
            <span className="attention-icon">
              {dashboard.attentionCount ? (
                <CircleAlert size={38} strokeWidth={1.35} />
              ) : (
                <CircleCheck size={38} strokeWidth={1.3} />
              )}
            </span>
            <h3>
              {dashboard.attentionCount
                ? dashboard.attentionCount + " 项工作待处理"
                : "一切就绪，安心创作"}
            </h3>
            <p>
              {dashboard.attentionCount
                ? "把未尽的工作，推进一小步。"
                : "当前没有待交付内容或待整理记录。"}
              <br />
              <span>
                {dashboard.attentionCount
                  ? "你的每一步，都在慢慢成形。"
                  : "留一点空间，给下一个好想法。"}
              </span>
            </p>
            {!!dashboard.readyDocuments.length && (
              <button
                className="attention-task"
                onClick={() => navigate("publish")}
              >
                <span className="status-dot unsaved" />
                {dashboard.readyDocuments.length} 份就绪内容待交付
                <ArrowRight size={14} />
              </button>
            )}
            {!!dashboard.pendingTasks.length && (
              <button className="attention-task" onClick={() => navigate("ai")}>
                <span className="status-dot" />
                {dashboard.pendingTasks.length} 条辅助记录待整理
                <ArrowRight size={14} />
              </button>
            )}
            <Button
              secondary={!dashboard.attentionCount}
              onClick={() =>
                navigate(
                  dashboard.pendingTasks.length &&
                    !dashboard.readyDocuments.length
                    ? "ai"
                    : "publish",
                )
              }
            >
              {dashboard.pendingTasks.length && !dashboard.readyDocuments.length
                ? "整理辅助记录"
                : "查看发布中心"}
              <ArrowRight size={16} />
            </Button>
          </div>
          <ContourLines className="attention-contours" />
        </section>
      </div>

      <div className="dashboard-bottom-grid">
        <section
          className="dashboard-panel metrics-panel"
          aria-labelledby="metrics-title"
        >
          <div className="dashboard-section-heading">
            <h2 id="metrics-title">工作概览</h2>
            <span className="section-annotation">GROW AT YOUR OWN PACE</span>
          </div>
          <div className="dashboard-metrics">
            {metrics.map(({ label, value, note, icon: Icon, run }) => (
              <button
                className="dashboard-metric"
                key={label}
                onClick={run}
                title={note}
              >
                <Icon size={26} strokeWidth={1.45} />
                <span>
                  <strong>{value}</strong>
                  <span>{label}</span>
                </span>
                <ArrowUpRightSmall />
              </button>
            ))}
          </div>
          <p className="metrics-note">
            每一份积累，都有自己的分量。<span>统计不含示例内容</span>
          </p>
        </section>
        <button
          className="studio-note-card"
          onClick={() => navigate("settings")}
        >
          <div className="architectural-frame" aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
          <span className="studio-note-eyebrow">YOUR QUIET CORNER</span>
          <strong>一间现代的研究工作室</strong>
          <span>汇聚思考，成就创作</span>
          <i className="note-rule" />
          <span className="studio-note-link">
            了解工作空间
            <ArrowRight size={14} />
          </span>
        </button>
      </div>

      {details && (
        <Modal
          label="内容详情"
          onClose={() => setDetails(null)}
          className="document-details-modal"
        >
          <div className="dialog-heading">
            <div>
              <span className={"kind-badge kind-" + details.kind}>
                {kindLabels[details.kind]}
              </span>
              <h2>{details.title}</h2>
            </div>
            <button
              className="icon-button"
              aria-label="关闭详情"
              onClick={() => setDetails(null)}
            >
              <X size={20} />
            </button>
          </div>
          <p className="detail-description">
            {details.description || "暂未填写摘要"}
          </p>
          <dl className="document-detail-grid">
            <div>
              <dt>所属项目</dt>
              <dd>
                {state.projects.find((item) => item.id === details.projectId)
                  ?.name || "未归入项目"}
              </dd>
            </div>
            <div>
              <dt>内容状态</dt>
              <dd>
                {details.status === "archived"
                  ? "已归档"
                  : details.status === "ready"
                    ? "就绪"
                    : "草稿"}
              </dd>
            </div>
            <div>
              <dt>已保存版本</dt>
              <dd>v{details.version}</dd>
            </div>
            <div>
              <dt>最近编辑</dt>
              <dd>{relativeDate(details.updatedAt)}</dd>
            </div>
            <div>
              <dt>公开情况</dt>
              <dd>
                {details.metadata.publicId
                  ? "已写入公开目录，线上状态请核对"
                  : "本地私有内容"}
              </dd>
            </div>
            <div>
              <dt>标签</dt>
              <dd>{details.tags.join(" / ") || "暂无标签"}</dd>
            </div>
          </dl>
          <div className="dialog-actions">
            <Button secondary onClick={() => setDetails(null)}>
              关闭
            </Button>
            <Button
              onClick={() => {
                setDetails(null);
                open(details);
              }}
            >
              <SquarePen size={16} />
              继续编辑
              <ArrowRight size={16} />
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function ArrowUpRightSmall() {
  return <ArrowRight className="metric-arrow" size={14} />;
}
