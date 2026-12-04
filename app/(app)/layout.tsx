import { requireUser } from "@/lib/auth/session";
import { AppShell } from "@/components/app-shell";
import { LiveAnnouncerProvider } from "@/components/live-announcer";
import { OfflineProvider } from "@/components/offline/offline-provider";
import { Toaster } from "@/components/ui/sonner";
import { scopedFor } from "@/lib/db/scoped";
import { features } from "@/lib/hosted/features";
import { Suspense } from "react";
import { WelcomeRedirect } from "@/components/onboarding/welcome-redirect";
import { ProductTour } from "@/components/onboarding/product-tour";
import { TermsGate } from "@/components/legal/terms-gate";
import { needsTerms, utcDay } from "@/lib/legal/gate";
import { userHash } from "@/lib/storage/keys";
import { adminOn, configuredAdminEmails, isAdminUser } from "@/lib/admin/require-admin";
import { balanceTone, getBalance, totalCredits } from "@/lib/credits/balance";
import { PaymentBanner } from "@/components/billing/payment-banner";
import { logout } from "./actions";
import { openPortalAction } from "./settings/plan/actions";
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
  // A failed renewal inside its grace period gets a banner with a way to fix the card.
  let graceEndsAt: Date | null = null;
  if (on.billing) {
    const sub = await scopedFor(user.id).subscription.get();
    const asOf = new Date();
    if (sub?.status === "past_due" && sub.graceEndsAt && sub.graceEndsAt >= asOf) graceEndsAt = sub.graceEndsAt;
  }
  return (
    <LiveAnnouncerProvider>
      <OfflineProvider userHash={hash} buildId={process.env.NEXT_PUBLIC_BUILD_ID ?? "dev"}>
        <AppShell email={user.email} userHash={hash} onSignOut={logout}
          balance={balance}
          isAdmin={on.admin && adminOn() && isAdminUser(user, configuredAdminEmails())}
        >
          {graceEndsAt ? <PaymentBanner graceEndsAt={graceEndsAt} openPortal={openPortalAction} /> : null}
          {children}
        </AppShell>
        <Toaster />
        <WelcomeRedirect hosted={on.hosted} onboardedAt={onboardedAt} />
        {/* Reads the URL's search params, so it needs its own boundary. */}
        <Suspense fallback={null}>
          <ProductTour />
        </Suspense>
        {on.legal && <TermsGate pending={termsPending} onAccept={acceptTermsAction} onSignOut={logout} />}
      </OfflineProvider>
    </LiveAnnouncerProvider>
  );
}
