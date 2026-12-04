"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { setSpeakOnAction } from "@/app/(speak)/speak/actions";
import { SPEAK_COPY } from "@/lib/speak/copy";

/** What every module page answers while the module is off in Settings. */
export function SpeakOff() {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const c = SPEAK_COPY.off;
  function turnOn() {
    startTransition(async () => {
      try {
        await setSpeakOnAction(true);
        router.refresh();
      } catch {
        toast.error(c.failed);
      }
    });
  }
  return (
    <main className="mx-auto grid w-full max-w-5xl justify-items-center px-4 py-12 md:px-6 md:py-24">
      <div className="flex max-w-xl flex-col items-center gap-4 text-center">
        <h1 className="text-xl font-semibold">{c.title}</h1>
        {c.lines.map((line) => (
          <p key={line} className="text-sm text-muted-foreground">
            {line}
          </p>
        ))}
        <div className="flex flex-wrap justify-center gap-2">
          <Button type="button" size="lg" disabled={pending} onClick={turnOn}>
            {c.turnOn}
          </Button>
          <Link href="/settings#speak" className={buttonVariants({ variant: "ghost", size: "lg" })}>
            {c.openSettings}
          </Link>
        </div>
      </div>
    </main>
  );
}
