import type { ContentDocument } from "../types";
import type {
  DocumentMetadata,
  PaperNote,
  PaperReaderState,
} from "@yanshan/content";
export type ReadingNote = PaperNote & {
  legacyKey?: "structure" | "reading" | "body";
};
export function getReaderState(metadata?: DocumentMetadata): PaperReaderState;
export function getReadingNotes(
  document: Pick<ContentDocument, "metadata" | "body" | "updatedAt"> &
    Partial<ContentDocument>,
): ReadingNote[];
export function makeCitation(
  document: Pick<ContentDocument, "metadata" | "title">,
): string;
export function toCslRecord(document: ContentDocument): Record<string, unknown>;
export function exportReadingNotes(document: ContentDocument): string;
export function makeTranslationPrompt(
  text: string,
  language: string,
  document: Pick<ContentDocument, "title">,
): string;
