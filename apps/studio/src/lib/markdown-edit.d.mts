export interface EditSelection {
  start: number;
  end: number;
}
export interface EditResult {
  text: string;
  selection: EditSelection;
}
export interface ListResult extends EditResult {
  handled: boolean;
}
export interface DocumentStats {
  chars: number;
  words: number;
  lines: number;
  paragraphs: number;
  readingMinutes: number;
}
export interface OutlineItem {
  level: number;
  text: string;
  line: number;
}
export function normalizeSelection(
  text: string,
  selection: EditSelection,
): EditSelection;
export function lineBounds(
  text: string,
  start: number,
  end: number,
): { from: number; to: number };
export function toggleInline(
  text: string,
  selection: EditSelection,
  marker: string,
  placeholder?: string,
): EditResult;
export function toggleLinePrefix(
  text: string,
  selection: EditSelection,
  kind: "heading" | "quote" | "ul" | "ol" | "task",
  level?: number,
): EditResult;
export function insertBlock(
  text: string,
  selection: EditSelection,
  block: string,
  caret?: number,
): EditResult;
export function insertLink(
  text: string,
  selection: EditSelection,
  label?: string,
  url?: string,
): EditResult;
export function insertImage(
  text: string,
  selection: EditSelection,
  alt?: string,
  url?: string,
): EditResult;
export function continueList(
  text: string,
  selection: EditSelection,
): ListResult;
export function indentLines(
  text: string,
  selection: EditSelection,
  direction: number,
): EditResult;
export function cursorPosition(
  text: string,
  offset: number,
): { line: number; column: number };
export function formatMarkdown(source: string): string;
export function formatDocument(
  text: string,
  selection: EditSelection,
): EditResult;
export function documentStats(source: string): DocumentStats;
export function outline(source: string): OutlineItem[];
