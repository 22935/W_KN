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
