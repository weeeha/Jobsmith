import { requireUser } from "@/lib/auth/session";
import { AppShell } from "@/components/app-shell";
import { LiveAnnouncerProvider } from "@/components/live-announcer";
import { OfflineProvider } from "@/components/offline/offline-provider";
import { Toaster } from "@/components/ui/sonner";
import { scopedFor } from "@/lib/db/scoped";
import { features } from "@/lib/hosted/features";
import { TermsGate } from "@/components/legal/terms-gate";
import { needsTerms, utcDay } from "@/lib/legal/gate";
import { userHash } from "@/lib/storage/keys";
import { logout } from "./actions";
import { acceptTermsAction } from "./legal-actions";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const hash = userHash(user.id);
  // One profile read per request: the terms gate and the daily last-seen stamp
  // both come from it. Neither runs on a self-hosted copy.
  const on = features();
  let termsPending = false;
  if (on.legal) {
    const s = scopedFor(user.id);
    const profile = await s.profile.get();
    termsPending = needsTerms(profile?.termsVersion ?? null, on.legal);
    const today = utcDay(new Date());
    if (profile?.lastSeenOn !== today) await s.profile.touchLastSeen(today);
  }
  return (
    <LiveAnnouncerProvider>
      <OfflineProvider userHash={hash} buildId={process.env.NEXT_PUBLIC_BUILD_ID ?? "dev"}>
        <AppShell email={user.email} userHash={hash} onSignOut={logout}>
          {children}
        </AppShell>
        <Toaster />
        {on.legal && <TermsGate pending={termsPending} onAccept={acceptTermsAction} onSignOut={logout} />}
      </OfflineProvider>
    </LiveAnnouncerProvider>
  );
}
