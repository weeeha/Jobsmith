"use client";

import { useRef, useTransition } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { pathAllowedWhilePending } from "@/lib/legal/gate";

// Blocks the app until the current terms are accepted. It has no close control:
// the way out is Accept, sign out, or Settings (where export and delete live).
export function TermsGate({
  pending,
  onAccept,
  onSignOut,
}: {
  pending: boolean;
  onAccept: () => Promise<void>;
  onSignOut: () => Promise<void>;
}) {
  const pathname = usePathname();
  const accept = useRef<HTMLButtonElement>(null);
  const [busy, startTransition] = useTransition();
  const open = pending && !pathAllowedWhilePending(pathname);

  return (
    <Dialog open={open} onOpenChange={() => {}} disablePointerDismissal>
      <DialogContent role="alertdialog" showCloseButton={false} initialFocus={accept}>
        <DialogHeader>
          <DialogTitle>Accept the terms to continue</DialogTitle>
          <DialogDescription>
            Read the{" "}
            <Link href="/terms" target="_blank" className="underline underline-offset-4">
              terms
            </Link>{" "}
            and the{" "}
            <Link href="/privacy" target="_blank" className="underline underline-offset-4">
              privacy page
            </Link>
            . They changed since you last accepted, or you have not accepted them yet.
          </DialogDescription>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          If you do not accept, you can{" "}
          <Link href="/settings" className="underline underline-offset-4">
            download or delete your data
          </Link>{" "}
          in Settings, or sign out.
        </p>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => startTransition(() => onSignOut())}>
            Sign out
          </Button>
          <Button ref={accept} type="button" disabled={busy} onClick={() => startTransition(() => onAccept())}>
            Accept
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
