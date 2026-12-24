import type { Scoped } from "@/lib/db/scoped";
import { HEALTH_REASONS } from "./messages";
import { PRESET_ATTRIBUTION, SOURCE_KIND_LABELS, isPresetKind, type FeedHealth, type FeedSourceKind, type ScanErrorCode } from "./values";

export type SourceRowView = {
  id: string;
  kind: FeedSourceKind;
  label: string;
  kindLabel: string;
  detail: string | null;
  companyHref: string | null;
  health: FeedHealth;
  healthLine: string | null;
  lastCheck: Date | null;
  listed: number;
  intervalHours: number;
  enabled: boolean;
  preset: boolean;
};

const hostOf = (url: string | null) => (url && URL.canParse(url) ? new URL(url).hostname : null);

// Every source of the user: tracked companies first, then feeds and presets, oldest first.
export async function loadSourcesView(s: Scoped): Promise<SourceRowView[]> {
  const [sources, companies] = await Promise.all([s.feedSource.list(), s.company.list()]);
  const names = new Map(companies.map((c) => [c.id, c.name]));
  const rows = sources.map((src): SourceRowView => {
    const params = (src.params ?? {}) as Record<string, string>;
    const preset = isPresetKind(src.kind);
    const label =
      src.kind === "company"
        ? (src.companyId ? names.get(src.companyId) : null) ?? "Company"
        : preset
          ? PRESET_ATTRIBUTION[src.kind as keyof typeof PRESET_ATTRIBUTION]
          : src.label ?? hostOf(src.url) ?? "Feed";
    const detail =
      src.kind === "remotive" ? `Category: ${params.category ?? "?"}` : src.kind === "remoteok" ? `Tag: ${params.tag ?? "?"}` : src.kind === "rss" ? hostOf(src.url) : null;
    const healthLine =
      src.health === "ok" || !src.errorCode ? null : (HEALTH_REASONS[src.errorCode as ScanErrorCode] ?? "unreadable answer");
    return {
      id: src.id,
      kind: src.kind,
      label,
      kindLabel: SOURCE_KIND_LABELS[src.kind],
      detail,
      companyHref: src.companyId ? `/companies/${src.companyId}` : null,
      health: src.health,
      healthLine,
      lastCheck: src.lastScanAt,
      listed: src.listedCount,
      intervalHours: src.intervalHours,
      enabled: src.enabled,
      preset,
    };
  });
  return rows.sort((a, b) => Number(b.kind === "company") - Number(a.kind === "company"));
}
