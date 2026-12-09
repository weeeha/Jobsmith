import { cn } from "cn";

function isStressed(syllable: string): boolean {
  return /\p{L}/u.test(syllable) && syllable === syllable.toUpperCase();
}

/**
 * A respelling such as STAKE-hold-er, drawn in lower case with the stressed
 * syllable bold and underlined. The label reads it for a screen reader.
 */
export function Stress({ respelling, className }: { respelling: string; className?: string }) {
  const parts = respelling.split("-");
  const label = parts.map((p) => (isStressed(p) ? `${p.toLowerCase()} (stressed)` : p.toLowerCase())).join(" ");
  return (
    <span aria-label={label} role="img" className={cn("wrap-anywhere text-muted-foreground", className)}>
      {parts.map((part, i) => (
        <span key={i}>
          {i > 0 ? "-" : null}
          {isStressed(part) ? (
            <b className="font-semibold text-foreground underline decoration-2 underline-offset-4">{part.toLowerCase()}</b>
          ) : (
            part.toLowerCase()
          )}
        </span>
      ))}
    </span>
  );
}
