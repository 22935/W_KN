import type { PaperAnnotation, PaperAnnotationKind } from "@yanshan/content";
export interface OutlineEntry {
  id: string;
  title: string;
  page: number | null;
  depth: number;
}
export interface PdfSelection {
  text: string;
  page: number;
  assetId: string;
}
export type InkTool = "select" | PaperAnnotationKind;
export type AnnotationDraft = Omit<PaperAnnotation, "id" | "createdAt" | "updatedAt">;
