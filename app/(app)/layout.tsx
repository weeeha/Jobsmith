import { requireUser } from "@/lib/auth/session";
import { AppShell } from "@/components/app-shell";
import { LiveAnnouncerProvider } from "@/components/live-announcer";
import { OfflineProvider } from "@/components/offline/offline-provider";
import { Toaster } from "@/components/ui/sonner";
import { scopedFor } from "@/lib/db/scoped";
import { features } from "@/lib/hosted/features";
import { WelcomeRedirect } from "@/components/onboarding/welcome-redirect";
import { TermsGate } from "@/components/legal/terms-gate";
import { needsTerms, utcDay } from "@/lib/legal/gate";
import { userHash } from "@/lib/storage/keys";
import { adminOn, configuredAdminEmails, isAdminUser } from "@/lib/admin/require-admin";
import { balanceTone, getBalance, totalCredits } from "@/lib/credits/balance";
import { logout } from "./actions";
import { acceptTermsAction } from "./legal-actions";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const hash = userHash(user.id);
  // One profile read per request: the terms gate and the daily last-seen stamp
  // both come from it. Neither runs on a self-hosted copy.
  const on = features();
  let termsPending = false;
  let onboardedAt: string | null = null;
  if (on.legal || on.hosted) {
    const s = scopedFor(user.id);
    const profile = await s.profile.get();
    onboardedAt = profile?.onboardedAt?.toISOString() ?? null;
    if (on.legal) {
      termsPending = needsTerms(profile?.termsVersion ?? null, on.legal);
      const today = utcDay(new Date());
      if (profile?.lastSeenOn !== today) await s.profile.touchLastSeen(today);
    }
  }
  // One balance read per request, for the account menu. Null when credits are off.
  let balance: { text: string; tone: "normal" | "warning" } | null = null;
  if (on.credits) {
    const b = await getBalance(scopedFor(user.id), new Date(), { enabled: true });
    if (b) {
      const total = totalCredits(b);
      balance = { text: `${total} ${total === 1 ? "credit" : "credits"}`, tone: balanceTone(b) };
    }
  }
  return (
    <LiveAnnouncerProvider>
      <OfflineProvider userHash={hash} buildId={process.env.NEXT_PUBLIC_BUILD_ID ?? "dev"}>
        <AppShell email={user.email} userHash={hash} onSignOut={logout}
          balance={balance}
          isAdmin={on.admin && adminOn() && isAdminUser(user, configuredAdminEmails())}
        >
          {children}
        </AppShell>
        <Toaster />
        <WelcomeRedirect hosted={on.hosted} onboardedAt={onboardedAt} />
        {on.legal && <TermsGate pending={termsPending} onAccept={acceptTermsAction} onSignOut={logout} />}
      </OfflineProvider>
    </LiveAnnouncerProvider>
  );
}
