import { costLineText } from "@/lib/credits/cost-line";

export { costLineText };

export function CostLine({ credits, remaining }: { credits: number; remaining: number }) {
  return (
    <p data-slot="cost-line" className="text-sm text-muted-foreground">
      {costLineText({ credits, remaining })}
    </p>
  );
}
