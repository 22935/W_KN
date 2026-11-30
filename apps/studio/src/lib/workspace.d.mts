import type { ContentDocument, State, Task } from "../types";

export interface RecentItem {
  id: string;
  title: string;
  description: string;
  kind: ContentDocument["kind"] | "project";
  updatedAt: string;
  status: string;
  projectName: string;
  document: ContentDocument | null;
}
export function getDashboardData(
  state: State,
  now?: Date,
): {
  continuing: ContentDocument | null;
  readyDocuments: ContentDocument[];
  pendingTasks: Task[];
  attentionCount: number;
  counts: {
    total: number;
    exported: number;
    projects: number;
    monthUpdated: number;
  };
};
export function getRecentItems(state: State, filter?: string): RecentItem[];
export function relativeDate(value: string, now?: Date): string;
