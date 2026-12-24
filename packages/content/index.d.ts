export type DocumentKind = "article" | "note" | "paper" | "diagram";
export interface PaperNote {
  id: string;
  title: string;
  content: string;
  quote: string;
  page?: number;
  assetId?: string;
  color: "green" | "orange" | "slate";
  kind: "note" | "translation";
  tags: string[];
  createdAt: string;
  updatedAt: string;
}
export interface PaperBookmark {
  id: string;
  assetId: string;
  page: number;
  label: string;
}
export type PaperAnnotationKind =
  | "pen"
  | "highlight"
  | "rect"
  | "arrow"
  | "text";
export type PaperAnnotationColor = "yellow" | "green" | "red" | "blue";
export interface PaperAnnotation {
  id: string;
  assetId: string;
  page: number;
  kind: PaperAnnotationKind;
  color: PaperAnnotationColor;
  strokeWidth: number;
  points: [number, number][];
  text: string;
  createdAt: string;
  updatedAt: string;
}
export interface PaperReaderState {
  schemaVersion: 1;
  favorite: boolean;
  readingStatus: "unread" | "reading" | "done";
  pdfAssetId: string | null;
  lastPage: number;
  publication: string;
  itemType:
    | "journalArticle"
    | "conferencePaper"
    | "preprint"
    | "book"
    | "thesis"
    | "report"
    | "document";
  volume: string;
  issue: string;
  pages: string;
  language: string;
  notes: PaperNote[];
  bookmarks: PaperBookmark[];
  annotations: PaperAnnotation[];
}
export interface RichTypography {
  font?: "sans" | "serif" | "kai" | "mono";
  size?: number;
  lineHeight?: number;
  width?: "normal" | "wide";
}
export interface DocumentMetadata {
  typography?: RichTypography;
  date?: string;
  category?: string;
  source?: string;
  cover?: string;
  featured?: boolean;
  sample?: boolean;
  publicId?: string;
  doi?: string;
  authors?: string;
  year?: string;
  overview?: string;
  structure?: string;
  reading?: string;
  reader?: PaperReaderState;
}
export interface ContentDocument {
  id: string;
  schemaVersion: number;
  version: number;
  title: string;
  kind: DocumentKind;
  body: string;
  format: "markdown" | "mermaid" | "latex" | "html";
  description: string;
  tags: string[];
  status: "draft" | "ready" | "archived";
  projectId: string | null;
  assetIds: string[];
  metadata: DocumentMetadata;
  createdAt: string;
  updatedAt: string;
  publishedVersion?: number;
}
export interface Entity {
  id: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  [key: string]: unknown;
}
export interface WorkItem {
  id: string;
  schemaVersion: number;
  version: number;
  createdAt: string;
  updatedAt: string;
  title: string;
  notes: string;
  scheduledDate: string | null;
  scheduledTime: string | null;
  priority: "low" | "normal" | "high";
  status: "todo" | "doing" | "done";
  projectId: string | null;
  documentId: string | null;
  completedAt: string | null;
}
export const SCHEMA_VERSION: number;
export const kinds: DocumentKind[];
export interface ContentBlock {
  id: string;
  schemaVersion: 1;
  type:
    | "paragraph"
    | "heading"
    | "code"
    | "image"
    | "formula"
    | "table"
    | "quote"
    | "mermaid"
    | "drawing"
    | "callout"
    | "raw";
  text?: string;
  attributes: Record<string, unknown>;
  children: ContentBlock[];
}
export interface Annotation {
  documentId: string;
  documentVersion: number;
  locator:
    | { kind: "layer"; layer: "overview" | "structure" | "reading" }
    | {
        kind: "pdf";
        page: number;
        quote?: string;
        rect?: [number, number, number, number];
      };
  body: string;
}
