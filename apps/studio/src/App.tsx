import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  ArrowUpRight,
  BookOpen,
  CalendarCheck2,
  Box,
  Home,
  Library,
  Menu,
  Moon,
  Network,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  Sparkles,
  Sun,
  X,
} from "lucide-react";
import type { ContentDocument, State } from "./types";
import { kindLabels } from "./types";
import { api, ApiError, errorText } from "./api";
import {
  parseRoute,
  resolveDocumentView,
  serializeRoute,
  type Route,
} from "./lib/router.mjs";
import Overview from "./views/Overview";
import LibraryView from "./views/Library";
import Editor from "./views/Editor";
import Resources from "./views/Resources";
import AI from "./views/AI";
import Publish from "./views/Publish";
import SettingsView from "./views/Settings";
import TaskPlanner from "./views/TaskPlanner";
import { Button } from "./components/Shared";
import {
  BrandMark,
  ContourLines,
  Landscape,
} from "./components/WorkspaceArtwork";
import {
  ConnectionLabel,
  NewContentDialog,
  SearchCommandDialog,
} from "./components/WorkspaceControls";

const navigation = [
  ["overview", "工作台", Home],
  ["library", "内容库", Library],
  ["papers", "论文阅读", BookOpen],
  ["planner", "任务与安排", CalendarCheck2],
  ["diagrams", "图解", Network],
  ["resources", "资源与模板", Box],
  ["publish", "发布中心", Send],
  ["settings", "设置", Settings],
] as const;
const MAIN_VIEWS = new Set<string>(navigation.map(([id]) => id));
const PaperReader = lazy(() => import("./views/PaperReader"));

interface LibraryFilters {
  filter: string;
  project: string;
  month: boolean;
  search: string;
  sort: string;
  layout: "list" | "grid";
  scope: string;
}
const emptyFilters = (): LibraryFilters => ({
  filter: "all",
  project: "all",
  month: false,
  search: "",
  sort: "updated",
  layout: "list",
  scope: "all",
});
const baseRoute = (): Route => ({
  view: "overview",
  documentId: null,
  projectId: null,
  kind: null,
  month: false,
  scope: null,
  sort: null,
  search: null,
  layout: null,
  from: null,
});

const initialTheme = () => {
  try {
    return localStorage.getItem("yanshan-theme") || "light";
  } catch {
    return "light";
  }
};

export default function App() {
  const [state, setState] = useState<State | null>(null);
  const stateRef = useRef<State | null>(null);
  stateRef.current = state;
  const [error, setError] = useState("");
  const [unauthorized, setUnauthorized] = useState(false);
  const [connected, setConnected] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [view, setView] = useState("overview");
  const [selection, setSelection] = useState<ContentDocument | null>(null);
  const [kind, setKind] = useState<ContentDocument["kind"]>("article");
  const [library, setLibrary] = useState<LibraryFilters>(emptyFilters);
  const [nonce, setNonce] = useState(0);
  const [notice, setNotice] = useState("");
  const [menu, setMenu] = useState(false);
  const [theme, setTheme] = useState(initialTheme);
  const [searchOpen, setSearchOpen] = useState(false);
  const [creationOpen, setCreationOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [templateBody, setTemplateBody] = useState("");
  const dirty = useRef(false);
  const origin = useRef("library");
  const sidebarRef = useRef<HTMLElement>(null);
  const routeRef = useRef<Route>(baseRoute());
  const pendingRoute = useRef<Route | null>(null);

  const notify = useCallback((message: string) => setNotice(message), []);
  const setDirty = useCallback((value: boolean) => {
    dirty.current = value;
  }, []);
  const reload = useCallback(async () => {
    try {
      const value = await api<State>("/v1/state");
      setState(value);
      setError("");
      setConnected(true);
    } catch (cause) {
      setConnected(false);
      throw cause;
    }
  }, []);
  const refresh = async () => {
    setRefreshing(true);
    try {
      await reload();
      notify("本地内容已更新");
    } catch (cause) {
      notify(errorText(cause));
    } finally {
      setRefreshing(false);
    }
  };

  // 写入地址栏：pushState 不触发 popstate，不会和应用内部导航形成回环。
  const writeRoute = useCallback((route: Route, replace = false) => {
    const hash = serializeRoute(route);
    routeRef.current = route;
    if (location.hash === hash) return;
    if (replace) history.replaceState(null, "", hash);
    else history.pushState(null, "", hash);
  }, []);

  // 从地址栏恢复视图、文档与筛选，是刷新/后退/直达链接的唯一入口。
  const hydrateRoute = useCallback((route: Route) => {
    routeRef.current = route;
    setMenu(false);
    setSearchOpen(false);
    setCreationOpen(false);
    if (route.view === "notfound") {
      setView("notfound");
      return;
    }
    if (route.view === "editor" || route.view === "reader") {
      const doc = route.documentId
        ? stateRef.current?.documents.find((item) => item.id === route.documentId)
        : null;
      if (route.documentId && !doc) {
        setView("notfound");
        return;
      }
      setSelection(doc ?? null);
      setKind(doc?.kind ?? (route.kind as ContentDocument["kind"]) ?? "article");
      setTemplateBody("");
      setView(doc ? resolveDocumentView(doc.kind) : "editor");
      setNonce((value) => value + 1);
      origin.current =
        route.from && MAIN_VIEWS.has(route.from) ? route.from : "library";
      return;
    }
    setLibrary({
      filter: route.kind || "all",
      project: route.projectId || "all",
      month: route.month,
      search: route.search || "",
      sort: route.sort || "updated",
      layout: route.layout || (route.view === "diagrams" ? "grid" : "list"),
      scope: route.scope || "all",
    });
    setKind((route.kind as ContentDocument["kind"]) || "article");
    setView(route.view);
  }, []);

  useEffect(() => {
    const onPop = () => {
      const route = parseRoute(location.hash);
      if (
        (route.view === "editor" || route.view === "reader") &&
        route.documentId &&
        !stateRef.current
      ) {
        pendingRoute.current = route;
        return;
      }
      hydrateRoute(route);
    };
    window.addEventListener("popstate", onPop);
    // 直接改写 location.hash（如测试或外部链接）触发 hashchange 而非 popstate。
    window.addEventListener("hashchange", onPop);
    const initial = parseRoute(location.hash);
    if (
      (initial.view === "editor" || initial.view === "reader") &&
      initial.documentId &&
      !stateRef.current
    ) {
      pendingRoute.current = initial;
    } else {
      hydrateRoute(initial);
    }
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("hashchange", onPop);
    };
  }, [hydrateRoute]);

  useEffect(() => {
    if (state && pendingRoute.current) {
      const route = pendingRoute.current;
      pendingRoute.current = null;
      hydrateRoute(route);
    }
  }, [state, hydrateRoute]);

  useEffect(() => {
    api("/v1/session", "POST", {})
      .then(reload)
      .catch((cause) => {
        setError(errorText(cause));
        setUnauthorized(cause instanceof ApiError && cause.status === 401);
      });
  }, [reload]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("yanshan-theme", theme);
    } catch {
      /* Theme still works for this session. */
    }
  }, [theme]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 6500);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    const fn = (event: BeforeUnloadEvent) => {
      if (dirty.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    const offline = () => setConnected(false);
    window.addEventListener("beforeunload", fn);
    window.addEventListener("offline", offline);
    return () => {
      window.removeEventListener("beforeunload", fn);
      window.removeEventListener("offline", offline);
    };
  }, []);
  useEffect(() => {
    const fn = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setMenu(false);
        setCreationOpen(false);
        setSearchOpen((value) => !value);
      }
      if (event.key === "Escape") {
        setMenu(false);
      }
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, []);
  useEffect(() => {
    if (!menu) return;
    const previous = document.body.style.overflow;
    const previousFocus = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    sidebarRef.current?.querySelector<HTMLElement>("button")?.focus();
    const containFocus = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setMenu(false);
      }
      if (event.key !== "Tab") return;
      const items = Array.from(
        sidebarRef.current?.querySelectorAll<HTMLElement>(
          "button:not(:disabled),a[href]",
        ) || [],
      ).filter((item) => item.getClientRects().length);
      const first = items[0],
        last = items.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", containFocus);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", containFocus);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [menu]);

  const canLeave = () =>
    !dirty.current ||
    confirm("当前有未保存修改，确定离开？可以先保存或导出正文。");
  const navigate = (target: string, resetFilters = true) => {
    if (!canLeave()) return false;
    dirty.current = false;
    if (target === "library" && resetFilters) setLibrary(emptyFilters());
    setView(target);
    setMenu(false);
    writeRoute({ ...baseRoute(), view: target as Route["view"] });
    return true;
  };
  const open = (doc: ContentDocument) => {
    if (!canLeave()) return;
    if (view !== "editor" && view !== "reader") origin.current = view;
    dirty.current = false;
    setSelection(doc);
    setKind(doc.kind);
    setView(resolveDocumentView(doc.kind));
    setNonce((value) => value + 1);
    setSearchOpen(false);
    setMenu(false);
    writeRoute({
      ...baseRoute(),
      view: resolveDocumentView(doc.kind),
      documentId: doc.id,
      from: origin.current,
    });
  };
  const onNew = (value = "article", body?: string) => {
    if (!canLeave()) return;
    if (view !== "editor" && view !== "reader") origin.current = view;
    dirty.current = false;
    setSelection(null);
    setTemplateBody(body || "");
    setKind(value as ContentDocument["kind"]);
    setView(value === "paper" ? "reader" : "editor");
    setNonce((number) => number + 1);
    setSearchOpen(false);
    setCreationOpen(false);
    setMenu(false);
    writeRoute({
      ...baseRoute(),
      view: "editor",
      kind: value,
      from: origin.current,
    });
  };
  const openProject = (id: string) => {
    if (!navigate("library")) return;
    setLibrary((old) => ({ ...old, project: id, month: false }));
    writeRoute({ ...baseRoute(), view: "library", projectId: id }, true);
  };
  const updateLibraryFilters = useCallback(
    (patch: Partial<LibraryFilters>) => {
      setLibrary((old) => {
        const next = { ...old, ...patch };
        const base = parseRoute(location.hash);
        const targetView = MAIN_VIEWS.has(base.view)
          ? (base.view as Route["view"])
          : "library";
        writeRoute(
          {
            ...baseRoute(),
            view: targetView,
            kind: next.filter !== "all" ? next.filter : null,
            projectId: next.project !== "all" ? next.project : null,
            month: next.month,
            search: next.search || null,
            sort: next.sort !== "updated" ? next.sort : null,
            layout: next.layout === "grid" ? "grid" : null,
            scope: next.scope !== "all" ? next.scope : null,
          },
          true,
        );
        return next;
      });
    },
    [writeRoute],
  );
  const toggleTheme = () =>
    setTheme((value) => (value === "light" ? "dark" : "light"));

  if (!state)
    return (
      <div className="session-screen">
        <div className="session-brand">
          <BrandMark />
        </div>
        <p className="eyebrow">YANSHAN / PRIVATE STUDIO</p>
        <h1>
          {unauthorized
            ? "从你的书斋入口进入"
            : error
              ? "工作台暂时无法连接"
              : "正在展开你的工作空间"}
        </h1>
        <p>{error || "读取本地内容与资源…"}</p>
        {unauthorized ? (
          <p>
            在终端运行 <code>npm run studio</code>，打开输出的完整会话链接。
          </p>
        ) : error ? (
          <Button
            onClick={async () => {
              try {
                await api("/v1/session", "POST", {});
                await reload();
              } catch (cause) {
                setError(errorText(cause));
              }
            }}
          >
            重新连接
          </Button>
        ) : (
          <span className="session-loading" aria-label="正在读取">
            <i />
            <i />
            <i />
          </span>
        )}
      </div>
    );

  const common = { state, reload, notify, open };
  const title =
    view === "reader"
      ? "论文阅读"
      : view === "editor"
        ? kindLabels[kind]
        : view === "ai"
          ? "AI 辅助"
          : view === "notfound"
            ? "页面不存在"
            : navigation.find(([id]) => id === view)?.[1];

  return (
    <>
      <a className="skip-link" href="#workspace-main">
        跳至工作区
      </a>
      {menu && (
        <button
          className="mobile-scrim"
          aria-label="关闭导航遮罩"
          onClick={() => setMenu(false)}
        />
      )}
      <aside ref={sidebarRef} className={"sidebar " + (menu ? "is-open" : "")}>
        <button
          className="sidebar-close icon-button"
          aria-label="关闭导航"
          onClick={() => setMenu(false)}
        >
          <X size={19} />
        </button>
        <a
          className="studio-brand"
          href="#"
          onClick={(event) => {
            event.preventDefault();
            navigate("overview");
          }}
        >
          <BrandMark />
          <span>
            {state.site.name}
            <small>{state.site.englishName}</small>
          </span>
        </a>
        <nav aria-label="工作台导航">
          {navigation.map(([id, label, Icon]) => (
            <button
              key={id}
              className={
                view === id ||
                (id === "library" && view === "editor") ||
                (id === "papers" && view === "reader")
                  ? "active"
                  : ""
              }
              aria-current={
                view === id || (id === "papers" && view === "reader")
                  ? "page"
                  : undefined
              }
              onClick={() => {
                if (id === "library") setLibrary((old) => ({ ...old, project: "all" }));
                navigate(id);
              }}
            >
              <Icon size={20} strokeWidth={1.6} />
              <span>{label}</span>
              {id === "library" && <small>{state.documents.length}</small>}
            </button>
          ))}
        </nav>
        <ContourLines className="sidebar-contours" />
        <div className="sidebar-bottom">
          <button
            className={
              view === "ai" ? "sidebar-utility active" : "sidebar-utility"
            }
            onClick={() => navigate("ai")}
          >
            <Sparkles size={18} strokeWidth={1.5} />
            <span>AI 辅助</span>
            <small>手动</small>
          </button>
          <button
            className="sidebar-utility"
            aria-label="切换深浅主题"
            onClick={toggleTheme}
          >
            {theme === "light" ? (
              <Sun size={19} strokeWidth={1.5} />
            ) : (
              <Moon size={19} strokeWidth={1.5} />
            )}
            <span>主题切换</span>
          </button>
          <a
            className="sidebar-utility sidebar-public"
            href="https://22935.github.io/W_KN/"
            target="_blank"
            rel="noreferrer"
          >
            <ArrowUpRight size={18} />
            <span>公开阅读站</span>
          </a>
          <div
            className={"local-status " + (connected ? "" : "is-disconnected")}
          >
            <span className="status-dot" />
            <span>本地工作区 · {connected ? "已连接" : "连接中断"}</span>
          </div>
        </div>
      </aside>
      <div className={"workspace view-" + view} inert={menu || undefined}>
        {(view === "overview" || view === "reader") && (
          <Landscape className="workspace-horizon" architectural />
        )}
        <header className="topbar">
          <button
            className="icon-button mobile-menu"
            aria-label="打开导航"
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            <Menu size={22} />
          </button>
          {view !== "overview" && view !== "reader" && (
            <span className="breadcrumb">
              <button onClick={() => navigate("overview")}>工作台</button>
              <span>/</span>
              {title}
            </span>
          )}
          <button
            className="search-trigger"
            onClick={() => setSearchOpen(true)}
          >
            <Search size={19} strokeWidth={1.7} />
            <span>搜索内容或命令</span>
            <kbd>Ctrl K</kbd>
          </button>
          <div className="topbar-actions">
            <ConnectionLabel
              connected={connected}
              onRefresh={() => void refresh()}
            />
            <button
              className="icon-button refresh-button"
              title="刷新本地数据"
              aria-label="刷新数据"
              disabled={refreshing}
              onClick={() => void refresh()}
            >
              <RefreshCw size={17} className={refreshing ? "spin" : ""} />
            </button>
            <span className="topbar-separator" />
            <button
              className="icon-button"
              aria-label="切换主题"
              title="切换深浅主题"
              onClick={toggleTheme}
            >
              {theme === "light" ? (
                <Sun size={21} strokeWidth={1.5} />
              ) : (
                <Moon size={20} strokeWidth={1.5} />
              )}
            </button>
            <button
              className="button new-content-button"
              aria-label="新建内容"
              onClick={() => setCreationOpen(true)}
            >
              <Plus size={17} />
              <span>新建内容</span>
            </button>
          </div>
        </header>
        {!connected && (
          <div className="connection-banner" role="alert">
            与本地工作台的连接已中断，未保存内容请先导出。
            <button onClick={() => void refresh()}>
              重新连接 <RefreshCw size={14} />
            </button>
          </div>
        )}
        <main
          id="workspace-main"
          className={
            "main-content " +
            (view === "editor"
              ? "is-editor"
              : view === "reader"
                ? "is-reader"
                : "")
          }
        >
          {view === "notfound" && (
            <div className="notfound-view">
              <span className="notfound-mark">404</span>
              <h1>这里没有可打开的内容</h1>
              <p>链接可能已失效，或这份内容已经被删除。你可以返回工作台继续。</p>
              <Button onClick={() => { navigate("overview"); }}>返回工作台</Button>
            </div>
          )}
          {view === "overview" && (
            <Overview
              {...common}
              onNew={() => setCreationOpen(true)}
              navigate={navigate}
              openProject={openProject}
              openMonth={() => {
                if (navigate("library")) {
                  setLibrary((old) => ({
                    ...old,
                    project: "all",
                    month: true,
                  }));
                  writeRoute(
                    { ...baseRoute(), view: "library", projectId: "all", month: true },
                    true,
                  );
                }
              }}
            />
          )}
          {view === "library" && (
            <LibraryView
              key={library.project + library.filter + (library.month ? "-month" : "") + library.scope}
              {...common}
              onNew={onNew}
              filters={library}
              onFilters={updateLibraryFilters}
            />
          )}
          {view === "papers" && (
            <LibraryView
              key="papers"
              {...common}
              kind="paper"
              onNew={onNew}
              filters={library}
              onFilters={updateLibraryFilters}
            />
          )}
          {view === "diagrams" && (
            <LibraryView
              key="diagrams"
              {...common}
              kind="diagram"
              onNew={onNew}
              filters={library}
              onFilters={updateLibraryFilters}
            />
          )}
          {view === "planner" && (
            <TaskPlanner {...common} setDirty={setDirty} />
          )}
          {view === "editor" && (
            <Editor
              key={nonce}
              {...common}
              initial={selection}
              initialBody={templateBody}
              kind={kind}
              setDirty={setDirty}
              onBack={() => navigate(origin.current, false)}
              backLabel={
                "返回" +
                (origin.current === "ai"
                  ? "AI 辅助"
                  : navigation.find(([id]) => id === origin.current)?.[1] ||
                    "内容库")
              }
            />
          )}
          {view === "reader" && (
            <Suspense
              fallback={
                <div className="reader-workspace-loading">
                  <BookOpen size={28} />
                  <p>正在打开阅读空间…</p>
                </div>
              }
            >
              <PaperReader
                key={nonce}
                {...common}
                initial={selection}
                setDirty={setDirty}
                onBack={() => navigate(origin.current, false)}
              />
            </Suspense>
          )}
          {view === "resources" && (
            <Resources
              {...common}
              onTemplate={(value, body) => {
                if (value === "prompt") {
                  if (navigate("ai")) setPrompt(body);
                } else onNew(value === "mermaid" ? "diagram" : "article", body);
              }}
            />
          )}
          {view === "ai" && (
            <AI
              key={prompt}
              {...common}
              initialPrompt={prompt}
              setDirty={setDirty}
            />
          )}
          {view === "publish" && <Publish {...common} />}
          {view === "settings" && (
            <SettingsView {...common} setDirty={setDirty} />
          )}
        </main>
        {view !== "editor" && view !== "reader" && (
          <footer className="workspace-footer">
            <span>{state.site.name} · 汇聚思考，成就创作</span>
            <span>
              <span className="footer-dot" /> LOCAL FIRST · MADE FOR YOUR MIND
            </span>
          </footer>
        )}
      </div>
      {notice && (
        <div className="notice" role="status">
          <span className="status-dot" />
          <span>{notice}</span>
          <button aria-label="关闭提示" onClick={() => setNotice("")}>
            <X size={16} />
          </button>
        </div>
      )}
      {searchOpen && (
        <SearchCommandDialog
          state={state}
          open={open}
          navigate={navigate}
          onNew={onNew}
          onClose={() => setSearchOpen(false)}
        />
      )}
      {creationOpen && (
        <NewContentDialog
          onNew={onNew}
          onClose={() => setCreationOpen(false)}
        />
      )}
    </>
  );
}
