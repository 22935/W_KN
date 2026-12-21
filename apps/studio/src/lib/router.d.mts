export interface Route {
  view:
    | "overview"
    | "library"
    | "papers"
    | "diagrams"
    | "resources"
    | "publish"
    | "planner"
    | "ai"
    | "settings"
    | "editor"
    | "reader"
    | "notfound";
  documentId: string | null;
  projectId: string | null;
  kind: string | null;
  month: boolean;
  scope: string | null;
  sort: string | null;
  search: string | null;
  layout: "grid" | null;
  from: string | null;
}
export function parseRoute(hash?: string): Route;
export function serializeRoute(route: Route): string;
export function resolveDocumentView(kind: string): "reader" | "editor";
