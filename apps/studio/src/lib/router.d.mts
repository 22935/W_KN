export interface Route {
  view:
    | "overview"
    | "library"
    | "write"
    | "papers"
    | "planner"
    | "settings"
    | "editor"
    | "reader"
    | "notfound";
  documentId: string | null;
  projectId: string | null;
  kind: string | null;
  format: string | null;
  month: boolean;
  scope: string | null;
  sort: string | null;
  search: string | null;
  layout: "grid" | null;
  from: string | null;
}
export function parseRoute(hash?: string): Route;
export function serializeRoute(route: Route): string;
export function resolveDocumentView(
  kind: string,
  format?: string | null,
): "reader" | "editor";
