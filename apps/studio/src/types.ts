import type { ContentDocument } from "@yanshan/content";
export type { ContentDocument };
export type { WorkItem } from "@yanshan/content";
export interface BaseEntity {
  id: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}
export interface Asset extends BaseEntity {
  name: string;
  mime: string;
  size: number;
  origin: string;
}
export interface Project extends BaseEntity {
  name: string;
  description: string;
}
export interface Template extends BaseEntity {
  title: string;
  kind: "prompt" | "mermaid" | "writing";
  body: string;
  description: string;
}
export interface Task extends BaseEntity {
  title: string;
  action: "polish" | "translate" | "summary";
  documentId: string | null;
  inputVersion: number | null;
  input: string;
  prompt: string;
  result: string;
  status: "pending" | "manual-complete";
}
export interface State {
  schemaVersion: number;
  documents: ContentDocument[];
  assets: Asset[];
  projects: Project[];
  templates: Template[];
  tasks: Task[];
  workItems: import("@yanshan/content").WorkItem[];
  site: { name: string; englishName: string; description: string };
  capabilities: Record<string, unknown>;
  git: { ready: boolean; status: string; hasRemote: boolean };
}
export interface ViewProps {
  state: State;
  reload: () => Promise<void>;
  notify: (text: string) => void;
  open: (doc: ContentDocument) => void;
}
export const kindLabels = {
  article: "文章",
  note: "笔记",
  paper: "阅读论文",
  diagram: "图解",
};

export type PlatformId = "csdn" | "juejin" | "zhihu" | "wechat";
export interface PlatformEntry {
  id: PlatformId;
  name: string;
}
export interface Account extends BaseEntity {
  platform: PlatformId;
  name: string;
}
export type DeliveryStatus =
  | "queued"
  | "running"
  | "prepared"
  | "needs-manual"
  | "needs-review"
  | "needs-verification"
  | "failed"
  | "confirmed-by-author";
export interface DeliveryPost {
  title: string;
  body: string;
  date: string;
  description: string;
  category: string;
  tags: string[];
  cover: string;
  source: string;
  sample: boolean;
  featured: boolean;
}
export interface DeliveryJob extends BaseEntity {
  accountId: string;
  accountName: string;
  platform: PlatformId;
  title: string;
  hash: string;
  status: DeliveryStatus;
  mode: "package" | "browser";
  documentId: string | null;
  post: DeliveryPost;
  warnings: string[];
  message: string;
  remoteUrl: string | null;
  confirmedAt: string | null;
}
export interface MigrationReport {
  name: string;
  ok: boolean;
  message: string;
  warnings: string[];
}
