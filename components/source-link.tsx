import { env } from "@/lib/env";
import { sourceUrl } from "@/lib/source-url";

// A server component with no session: the sign-in page is signed out.
export function SourceLink({ className }: { className?: string }) {
  const href = sourceUrl({ ...process.env, SOURCE_URL: env().SOURCE_URL });
  return (
    <a href={href} rel="noopener noreferrer" className={className ?? "inline-flex min-h-6 items-center underline underline-offset-4 hover:text-foreground"}>
      Source code
    </a>
  );
}
