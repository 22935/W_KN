import type { RichTypography } from "@yanshan/content";

export type RichFontId = "sans" | "serif" | "kai" | "mono";
export type RichTypographyInput = RichTypography | null | undefined;
export interface RichTypographyResolved {
  font: RichFontId;
  size: number;
  lineHeight: number;
  width: "normal" | "wide";
}
export interface RichTextStats {
  chars: number;
  words: number;
  lines: number;
  paragraphs: number;
  readingMinutes: number;
}

export const RICH_FONTS: Record<RichFontId, { label: string; css: string }>;
export const RICH_SIZES: number[];
export const TYPOGRAPHY_LINE_HEIGHTS: number[];
export const TYPOGRAPHY_WIDTHS: Record<"normal" | "wide", string>;
export const DEFAULT_TYPOGRAPHY: RichTypographyResolved;

export function normalizeTypography(
  input?: RichTypographyInput,
): RichTypographyResolved;
export function escapeHtml(value: unknown): string;
export function htmlToPlainText(html: string): string;
export function richTextStats(html: string): RichTextStats;
export function richHtmlToMarkdown(html: string): string;
export function looksLikeHtml(value: string): boolean;
export function sanitizeRichHtml(html: string): string;
export function buildRichExport(input: {
  title: string;
  html: string;
  typography?: RichTypographyInput;
}): string;
