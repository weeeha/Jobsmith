import type { ReactNode } from "react";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { SourceLink } from "@/components/source-link";

// The frame every signed-out page shares: a centered card, one real h1 and the
// AGPL source link. Hand-written because the registry's auth-shell item could
// not be fetched without network access (docs/design-system.md).
export function AuthShell({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <main className="relative flex min-h-dvh items-center justify-center p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          {/* A real <h1>: CardTitle is a plain div with no heading semantics. */}
          <h1 className="font-heading text-base leading-snug font-medium">{title}</h1>
          {description && <CardDescription>{description}</CardDescription>}
        </CardHeader>
        <CardContent className="flex flex-col gap-6">{children}</CardContent>
      </Card>
      <footer className="absolute inset-x-0 bottom-0 p-4 text-center text-xs text-muted-foreground">
        <SourceLink />
      </footer>
    </main>
  );
}
