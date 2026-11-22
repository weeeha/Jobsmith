import { conversionText } from "@/lib/funnel/format";
import type { FunnelTiles as FunnelTilesData } from "@/lib/funnel/report";

/** The five headline numbers. A percentage always carries its count. */
export function FunnelTiles({ tiles }: { tiles: FunnelTilesData }) {
  const items: { label: string; value: string }[] = [
    { label: "Jobs", value: String(tiles.jobs) },
    { label: "Applied", value: String(tiles.applied) },
    { label: "Interviews", value: String(tiles.interviews) },
    { label: "Offers", value: String(tiles.offers) },
    { label: "Response rate", value: conversionText(tiles.responseRate) },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {items.map((item) => (
        <div key={item.label} className="min-w-0 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <dt className="text-xs font-medium text-muted-foreground">{item.label}</dt>
          <dd className="mt-1 break-words text-xl font-semibold tabular-nums text-foreground">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
