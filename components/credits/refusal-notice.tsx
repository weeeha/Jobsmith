import { refusalMessage, type RefusalCode, type RefusalContext } from "@/lib/credits/refusal";
import { cn } from "@/lib/utils";

/** One plain sentence saying why a paid action is unavailable. Read out when it appears. */
export function RefusalNotice({
  code,
  context,
  className,
}: {
  code: RefusalCode;
  context?: RefusalContext;
  className?: string;
}) {
  return (
    <p role="status" data-slot="refusal-notice" className={cn("break-words text-sm text-muted-foreground", className)}>
      {refusalMessage(code, context)}
    </p>
  );
}
