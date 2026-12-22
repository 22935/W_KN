export interface StatusAxis {
  id: string;
  label: string;
  tone: "ready" | "muted" | "draft" | "warning" | "success" | "info" | "danger";
}
export function lifecycleAxis(doc: { status?: string } | null): StatusAxis;
export function deliveryAxis(
  doc: { metadata?: { publicId?: string } } | null,
  evidence?: { synced?: boolean; verified?: boolean; manual?: boolean },
): StatusAxis;
export function saveAxis(session?: {
  dirty?: boolean;
  saving?: boolean;
  saved?: boolean;
  conflict?: boolean;
  offline?: boolean;
  recovered?: boolean;
}): StatusAxis;
export function statusSummary(
  doc: { status?: string; version?: number; metadata?: { publicId?: string } } | null,
  evidence?: { synced?: boolean; verified?: boolean; manual?: boolean },
  session?: {
    dirty?: boolean;
    saving?: boolean;
    saved?: boolean;
    conflict?: boolean;
    offline?: boolean;
    recovered?: boolean;
  },
): string;
