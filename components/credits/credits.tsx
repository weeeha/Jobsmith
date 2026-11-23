import { cn } from "@/lib/utils";

// Stand-in for the Super AI registry item `credits`: the registry could not be
// fetched when this was built (no network). Same job, plain markup, semantic
// tokens only. Swap for the registry item when it can be installed.

function Bar({ value, max, tone, label }: { value: number; max: number; tone: "normal" | "warning"; label: string }) {
  const percent = max > 0 ? Math.min(100, Math.max(0, Math.round((value / max) * 100))) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      className="h-2 w-full overflow-hidden rounded-full bg-muted"
    >
      <div
        className={cn("h-full rounded-full", tone === "warning" ? "bg-destructive" : "bg-primary")}
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

export function CreditsPiece({
  allowance,
  periodAllowance,
  bonus,
  tone,
  className,
}: {
  allowance: number;
  periodAllowance: number;
  bonus: number;
  tone: "normal" | "warning";
  className?: string;
}) {
  const headline = periodAllowance > 0 ? `${allowance} of ${periodAllowance} left` : `${allowance + bonus} credits left`;
  return (
    <div data-slot="credits" className={cn("flex flex-col gap-2", className)}>
      <p className={cn("text-sm font-medium", tone === "warning" ? "text-destructive" : "text-foreground")}>{headline}</p>
      {periodAllowance > 0 ? <Bar value={allowance} max={periodAllowance} tone={tone} label="Credits left this period" /> : null}
      {bonus > 0 && periodAllowance > 0 ? (
        <p className="text-sm text-muted-foreground">
          Plus {bonus} bonus {bonus === 1 ? "credit" : "credits"} that do not expire.
        </p>
      ) : null}
    </div>
  );
}
