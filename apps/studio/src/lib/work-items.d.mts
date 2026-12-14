import type { WorkItem } from "@yanshan/content";
export type TaskScope =
  "today" | "upcoming" | "inbox" | "all" | "done" | "date";
export function localDateKey(date?: Date): string;
export function calendarDays(start: string, count?: number): string[];
export function dateLabel(value: string | null, today?: string): string;
export function getPlannerData(
  items?: WorkItem[],
  today?: string,
): {
  active: WorkItem[];
  overdue: WorkItem[];
  today: WorkItem[];
  upcoming: WorkItem[];
  inbox: WorkItem[];
  done: WorkItem[];
};
export function filterWorkItems(
  items: WorkItem[],
  options?: {
    scope?: TaskScope;
    today?: string;
    date?: string;
    query?: string;
    projectId?: string;
  },
): WorkItem[];
