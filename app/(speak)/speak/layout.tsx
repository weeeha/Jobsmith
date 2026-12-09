import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { LiveAnnouncerProvider } from "@/components/live-announcer";
import { Toaster } from "@/components/ui/sonner";
import { scopedFor } from "@/lib/db/scoped";
import { features } from "@/lib/hosted/features";
import { needsTerms } from "@/lib/legal/gate";

// Say it out loud is full screen: no app rail. The terms gate still holds:
// while terms are pending the module sends the user back to the app, where
// the gate asks for them.
export default async function SpeakLayout({ children }: LayoutProps<"/speak">) {
  const user = await requireUser();
  const on = features();
  if (on.legal) {
    const profile = await scopedFor(user.id).profile.get();
    if (needsTerms(profile?.termsVersion ?? null, on.legal)) redirect("/");
  }
  return (
    <LiveAnnouncerProvider>
      <div className="flex min-h-dvh flex-col bg-background text-foreground">{children}</div>
      <Toaster />
    </LiveAnnouncerProvider>
  );
}
