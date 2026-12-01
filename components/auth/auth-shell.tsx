import type { ReactNode } from "react";
import { AUTH_PANEL_CLASS, AUTH_TITLE_CLASS, AuthMark } from "@/components/auth/auth-mark";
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
      <div className={AUTH_PANEL_CLASS}>
        <AuthMark />
        <div className="flex flex-col gap-1">
          <h1 className={AUTH_TITLE_CLASS}>{title}</h1>
          {description && <p className="text-muted-foreground">{description}</p>}
        </div>
        <div className="flex flex-col gap-6">{children}</div>
      </div>
      <footer className="absolute inset-x-0 bottom-0 p-4 text-center text-xs text-muted-foreground">
        <SourceLink />
      </footer>
    </main>
  );
}
