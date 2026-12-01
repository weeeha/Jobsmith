"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { needsWelcome, WELCOME_PATH } from "@/lib/onboarding/welcome";

// Sends a hosted account that has not finished the welcome page there. It runs
// on every client navigation, not only on a full page load, so the app shell's
// links cannot walk around it. Settings stays reachable for export and delete.
export function WelcomeRedirect({ hosted, onboardedAt }: { hosted: boolean; onboardedAt: string | null }) {
  const pathname = usePathname();
  const router = useRouter();
  const pending = needsWelcome({ hosted, onboardedAt: onboardedAt === null ? null : new Date(onboardedAt), pathname });
  React.useEffect(() => {
    if (pending) router.replace(WELCOME_PATH);
  }, [pending, router]);
  return null;
}
