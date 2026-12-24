import type { PaperAnnotationColor, PaperAnnotationKind } from "@yanshan/content";
export type UnitPoint = [number, number];
export declare const ANNOTATION_COLORS: Record<PaperAnnotationColor, string>;
export declare const ANNOTATION_KIND_LABELS: Record<PaperAnnotationKind, string>;
export declare const ANNOTATION_COLOR_LABELS: Record<PaperAnnotationColor, string>;
export function normalizeRotation(rotation: number): number;
export function rotatePoint(point: UnitPoint, rotation: number): UnitPoint;
export function unrotatePoint(point: UnitPoint, rotation: number): UnitPoint;
export function clampPoint(
  point: UnitPoint,
  min?: number,
  max?: number,
): UnitPoint;
export function roundPoint(point: UnitPoint, digits?: number): UnitPoint;
export function rotatedPageSize(
  width: number,
  height: number,
  rotation: number,
): { width: number; height: number };
export function toSvgPoints(
  points: UnitPoint[],
  rotation: number,
  pageWidth: number,
  pageHeight: number,
): UnitPoint[];
export function pathFromPoints(points: UnitPoint[]): string;
export function polylineLength(points: UnitPoint[]): number;
export function arrowHeadPoints(
  from: UnitPoint,
  to: UnitPoint,
  headSize: number,
): UnitPoint[];
export function arrowLineEnd(
  from: UnitPoint,
  to: UnitPoint,
  headSize: number,
): UnitPoint;
export function appendStrokePoint(
  points: UnitPoint[],
  point: UnitPoint,
  minDistance?: number,
  limit?: number,
): UnitPoint[];
export function isValidDraft(kind: PaperAnnotationKind, points: UnitPoint[]): boolean;
export function annotationSummary(
  annotation: { kind: PaperAnnotationKind; text?: string },
): string;
