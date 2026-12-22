// 工作台可恢复 hash 路由：纯解析/序列化，不依赖浏览器全局，便于单元测试。
// 目标地址见 docs/superpowers/specs/2026-11-26-frontend-product-design.md §5.3。
//
//   #/overview
//   #/library?kind=article&project=p1&month=1&scope=all&sort=updated&search=关键词&view=list
//   #/documents/:id?from=library
//   #/documents/new?kind=note&format=latex&from=write
//   #/projects/:id
//   #/write  #/papers  #/planner  #/settings
//
// 会话 token 由 api.ts 在模块加载时从 #token=… 消费并清理，本模块不处理 token。

const VIEWS = [
  "overview",
  "library",
  "write",
  "papers",
  "planner",
  "settings",
  "notfound",
];

const ENCODABLE = ["kind", "format", "project", "scope", "sort", "search", "view", "from"];

function text(params, key) {
  const value = params.get(key);
  return value === null || value === "" ? null : value;
}

function normaliseKind(value) {
  return ["article", "note", "paper", "diagram"].includes(value) ? value : null;
}

function normaliseFormat(value) {
  return ["markdown", "mermaid", "latex"].includes(value) ? value : null;
}

/**
 * 从 hash 片段解析路由。空 hash 与 "#token=…" 均回到工作台首页。
 * @param {string} hash
 */
export function parseRoute(hash = "") {
  const raw = String(hash || "").replace(/^#/, "");
  const question = raw.indexOf("?");
  const pathPart = question < 0 ? raw : raw.slice(0, question);
  const queryPart = question < 0 ? "" : raw.slice(question + 1);
  const segments = pathPart
    .split("/")
    .filter(Boolean)
    .map((segment) => {
      try {
        return decodeURIComponent(segment);
      } catch {
        return segment;
      }
    });
  let params;
  try {
    params = new URLSearchParams(queryPart);
  } catch {
    params = new URLSearchParams();
  }

  // 会话链接形如 #token=…：没有路径分隔符，是尚未被 api.ts 消费的 token。
  if (pathPart && !pathPart.startsWith("/") && /^token=/.test(pathPart)) {
    return {
      view: "overview",
      documentId: null,
      projectId: null,
      kind: null,
      format: null,
      month: false,
      scope: null,
      sort: null,
      search: null,
      layout: null,
      from: null,
    };
  }

  const route = {
    view: "overview",
    documentId: null,
    projectId: null,
    kind: null,
    format: null,
    month: params.get("month") === "1",
    scope: text(params, "scope"),
    sort: text(params, "sort"),
    search: text(params, "search"),
    layout: text(params, "view") === "grid" ? "grid" : null,
    from: text(params, "from"),
  };

  if (!segments.length) return route;

  if (segments[0] === "documents") {
    const id = segments[1];
    if (!id) {
      route.view = "notfound";
      return route;
    }
    if (id === "new") {
      route.view = "editor";
      route.kind = normaliseKind(text(params, "kind")) || "article";
      route.format = normaliseFormat(text(params, "format"));
      return route;
    }
    route.view = "editor";
    route.documentId = id;
    return route;
  }

  if (segments[0] === "projects") {
    const id = segments[1];
    if (!id) {
      route.view = "notfound";
      return route;
    }
    route.view = "library";
    route.projectId = id;
    return route;
  }

  if (segments.length === 1 && VIEWS.includes(segments[0])) {
    route.view = segments[0];
    route.kind = normaliseKind(text(params, "kind"));
    route.projectId = text(params, "project");
    return route;
  }
  route.view = "notfound";
  return route;
}

/**
 * 把路由序列化为 hash 字符串（含前导 #）。参数顺序固定，便于比较与分享。
 * @param {ReturnType<typeof parseRoute>} route
 */
export function serializeRoute(route) {
  const params = new URLSearchParams();
  for (const key of ENCODABLE) {
    // layout 对应查询参数 view，route.view 是主视图名，不可混用。
    const value = key === "view" ? route?.layout : route?.[key];
    if (value === null || value === undefined || value === "") continue;
    if (key === "view" && value !== "grid") continue;
    params.set(key, String(value));
  }
  if (route?.month) params.set("month", "1");

  let path;
  if (route?.view === "editor" || route?.view === "reader") {
    path = route.documentId
      ? `/documents/${encodeURIComponent(route.documentId)}`
      : "/documents/new";
  } else if (
    route?.view === "library" &&
    route?.projectId &&
    route.projectId !== "all"
  ) {
    path = `/projects/${encodeURIComponent(route.projectId)}`;
    params.delete("project");
  } else if (route?.view === "notfound") {
    path = "/notfound";
  } else {
    path = `/${VIEWS.includes(route?.view) ? route.view : "overview"}`;
  }

  const query = params.toString();
  return `#${path}${query ? `?${query}` : ""}`;
}

/**
 * 文档路由的实际视图由 kind + format 决定：
 * 阅读论文（paper + markdown）进阅读器，其余进编辑器。
 * 自写的 LaTeX 学术论文（paper + latex）走编辑器源码工作区。
 */
export function resolveDocumentView(kind, format) {
  return kind === "paper" && format !== "latex" ? "reader" : "editor";
}
