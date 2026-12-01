import type { FunnelTiles as FunnelTilesData } from "@/lib/funnel/report";

/** The four headline numbers. The response rate has its own card, "Who replied". */
export function FunnelTiles({ tiles }: { tiles: FunnelTilesData }) {
  const items: { label: string; value: string }[] = [
    { label: "Jobs", value: String(tiles.jobs) },
    { label: "Applied", value: String(tiles.applied) },
    { label: "Interviews", value: String(tiles.interviews) },
    { label: "Offers", value: String(tiles.offers) },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {items.map((item) => (
        <div key={item.label} className="min-w-0 well p-4">
          <dt className="text-xs font-medium text-muted-foreground">{item.label}</dt>
          <dd className="mt-1 break-words text-xl font-semibold tabular-nums text-foreground">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
