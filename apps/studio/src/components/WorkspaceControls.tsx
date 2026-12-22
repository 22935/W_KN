import { useEffect, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  CalendarCheck2,
  Check,
  ChevronRight,
  FilePenLine,
  FileText,
  Search,
  Settings,
  X,
} from "lucide-react";
import { Modal } from "./Shared";
import { kindLabels, type ContentDocument, type State } from "../types";

// 三类文章：复用现有 kind，用 format 区分正文格式。
// 随笔 = note，技术博客 = article，学术论文 = paper + latex。
const newKinds = [
  {
    kind: "note",
    format: "markdown",
    title: "随笔",
    text: "随手记录想法，慢慢整理成篇",
    icon: FileText,
  },
  {
    kind: "article",
    format: "markdown",
    title: "技术博客",
    text: "把一个技术问题讲清楚",
    icon: FilePenLine,
  },
  {
    kind: "paper",
    format: "latex",
    title: "学术论文",
    text: "LaTeX 源码写作，实时预览排版",
    icon: BookOpen,
  },
] as const;

export function NewContentDialog({
  onNew,
  onClose,
}: {
  onNew: (kind: string, body?: string, format?: string) => void;
  onClose: () => void;
}) {
  return (
    <Modal label="新建内容" onClose={onClose} className="create-modal">
      <div className="dialog-heading">
        <div>
          <h2>新建内容</h2>
          <p>选择文章类型，进入写作。</p>
        </div>
        <button className="icon-button" aria-label="关闭新建" onClick={onClose}>
          <X size={20} />
        </button>
      </div>
      <div className="create-options">
        {newKinds.map(({ kind, format, title, text, icon: Icon }) => (
          <button key={kind} onClick={() => onNew(kind, undefined, format)}>
            <span className={`create-icon kind-${kind}`}>
              <Icon size={23} strokeWidth={1.5} />
            </span>
            <span>
              <strong>{title}</strong>
              <small>{text}</small>
            </span>
            <ChevronRight size={16} />
          </button>
        ))}
      </div>
      <div className="create-footnote">
        <span className="status-dot" />
        <p>内容默认保存在本地，公开发布需要单独确认。</p>
      </div>
    </Modal>
  );
}

export function SearchCommandDialog({
  state,
  open,
  navigate,
  onNew,
  onClose,
}: {
  state: State;
  open: (doc: ContentDocument) => void;
  navigate: (view: string) => void;
  onNew: (kind: string, body?: string, format?: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const commands = [
    ...newKinds.map(({ kind, format, title, icon }) => ({
      id: `new-${kind}`,
      title: `新建${title}`,
      description: "创建内容",
      icon,
      run: () => onNew(kind, undefined, format),
    })),
    {
      id: "write",
      title: "打开编辑区",
      description: "新建文章或继续写作",
      icon: FilePenLine,
      run: () => navigate("write"),
    },
    {
      id: "library",
      title: "打开内容库",
      description: "查看全部内容与项目",
      icon: FileText,
      run: () => navigate("library"),
    },
    {
      id: "planner",
      title: "打开日程表",
      description: "查看待办、日期与一周计划",
      icon: CalendarCheck2,
      run: () => navigate("planner"),
    },
    {
      id: "settings",
      title: "设置与备份",
      description: "管理品牌、偏好与本地数据",
      icon: Settings,
      run: () => navigate("settings"),
    },
  ].filter((item) => item.title.includes(query.trim()));
  const documents = [...state.documents]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .filter((doc) =>
      `${doc.title} ${doc.description} ${doc.tags.join(" ")}`
        .toLocaleLowerCase()
        .includes(query.trim().toLocaleLowerCase()),
    )
    .slice(0, query.trim() ? 10 : 5)
    .map((doc) => ({
      id: doc.id,
      title: doc.title,
      description: `${kindLabels[doc.kind]} · ${doc.description || doc.tags.join(" / ") || "本地内容"}`,
      icon: FileText,
      run: () => open(doc),
    }));
  const results = [...documents, ...commands];
  const selected = Math.min(active, Math.max(0, results.length - 1));
  const selectedId = results[selected]?.id;
  useEffect(() => {
    if (selectedId)
      document
        .getElementById(`command-${selectedId}`)
        ?.scrollIntoView({ block: "nearest" });
  }, [selectedId]);
  const execute = (run: () => void) => {
    onClose();
    run();
  };
  return (
    <Modal label="搜索内容与命令" onClose={onClose} className="search-modal">
      <div className="search-modal-input">
        <Search size={22} strokeWidth={1.7} />
        <input
          autoFocus
          value={query}
          aria-label="搜索内容与命令"
          placeholder="搜索标题、标签、摘要或输入命令…"
          aria-controls="command-results"
          aria-activedescendant={
            results.length ? `command-${results[selected].id}` : undefined
          }
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              setActive(
                (value) =>
                  (value +
                    (event.key === "ArrowDown" ? 1 : -1) +
                    Math.max(1, results.length)) %
                  Math.max(1, results.length),
              );
            }
            if (event.key === "Enter" && results[selected]) {
              event.preventDefault();
              execute(results[selected].run);
            }
          }}
        />
        <button
          className="search-escape"
          onClick={onClose}
          aria-label="关闭搜索"
        >
          Esc
        </button>
      </div>
      <div className="command-results" id="command-results">
        {!results.length && (
          <div className="search-no-results">
            <Search size={28} />
            <strong>没有找到相关内容</strong>
            <p>试试其他标题、标签，或输入“新建”。</p>
          </div>
        )}
        {documents.length > 0 && (
          <p className="command-group-label">
            {query.trim() ? "匹配内容" : "最近内容"}
          </p>
        )}
        {results.map((item, index) => (
          <div key={item.id}>
            {index === documents.length && commands.length > 0 && (
              <p className="command-group-label">快捷命令</p>
            )}
            <button
              id={`command-${item.id}`}
              className={`command-result ${selected === index ? "is-selected" : ""}`}
              onMouseMove={() => setActive(index)}
              onClick={() => execute(item.run)}
            >
              <item.icon size={19} strokeWidth={1.6} />
              <span>
                <strong>{item.title}</strong>
                <small>{item.description}</small>
              </span>
              {selected === index ? (
                <ArrowRight size={16} />
              ) : (
                <ChevronRight size={15} />
              )}
            </button>
          </div>
        ))}
      </div>
      <div className="command-footer">
        <span>仅搜索本机标题、标签与摘要</span>
        <span>
          <kbd>↑</kbd>
          <kbd>↓</kbd> 选择 <kbd>↵</kbd> 打开
        </span>
      </div>
    </Modal>
  );
}

export function ConnectionLabel({
  connected,
  onRefresh,
}: {
  connected: boolean;
  onRefresh: () => void;
}) {
  return (
    <button
      className={`connection-label ${connected ? "" : "is-disconnected"}`}
      onClick={onRefresh}
      title="点击重新读取本地工作台状态"
    >
      <span className="status-dot" />
      {connected ? "已连接" : "连接中断"}
      <span className="sr-only">，点击刷新</span>
      {connected && <Check size={11} className="connection-check" />}
    </button>
  );
}
