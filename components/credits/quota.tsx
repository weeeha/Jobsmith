import { cn } from "@/lib/utils";

// Stand-in for the Super AI registry item `quota` (see credits.tsx).

export function QuotaPiece({
  label,
  used,
  cap,
  unit,
  className,
}: {
  label: string;
  used: number;
  cap: number;
  unit: string;
  className?: string;
}) {
  const percent = cap > 0 ? Math.min(100, Math.round((used / cap) * 100)) : 0;
  const full = used >= cap;
  return (
    <div data-slot="quota" className={cn("flex flex-col gap-1", className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="text-foreground">{label}</span>
        <span className={cn("break-words", full ? "text-destructive" : "text-muted-foreground")}>
          {used.toLocaleString("en-US")} of {cap.toLocaleString("en-US")} {unit}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={cap}
        aria-valuenow={Math.min(used, cap)}
        className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
      >
        <div className={cn("h-full rounded-full", full ? "bg-destructive" : "bg-primary")} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
