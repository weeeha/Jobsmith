"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { SettingsSection } from "@/components/settings/settings-section";
import { setSpeakOnAction } from "@/app/(speak)/speak/actions";
import { speakHref } from "@/lib/speak/pages";
import { cn } from "@/lib/utils";

export const SPEAK_SETTINGS_COPY = {
  title: "Say it out loud",
  intro: "Speaking practice for interviews, recorded and played back in this browser.",
  label: "Speaking practice",
  help: "Adds Say it out loud to Library and to each job's Prep tab. Off by default.",
  open: "Open Say it out loud",
  failed: "That change was not saved. Try again.",
} as const;

export function SpeakSection({ on }: { on: boolean }) {
  const router = useRouter();
  const [checked, setChecked] = React.useState(on);
  const [pending, startTransition] = React.useTransition();
  const c = SPEAK_SETTINGS_COPY;
  function toggle() {
    const next = !checked;
    setChecked(next);
    startTransition(async () => {
      try {
        await setSpeakOnAction(next);
        router.refresh();
      } catch {
        setChecked(!next);
        toast.error(c.failed);
      }
    });
  }
  return (
    <SettingsSection id="speak" title={c.title} intro={c.intro}>
      <div className="flex items-start gap-3">
        <button
          type="button"
          role="switch"
          id="speak-switch"
          aria-checked={checked}
          aria-describedby="speak-switch-help"
          disabled={pending}
          onClick={toggle}
          className={cn(
            "relative mt-0.5 inline-flex h-5 w-9 flex-none items-center rounded-full border border-transparent transition-colors duration-fast ease-standard outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50",
            checked ? "bg-primary" : "bg-input",
          )}
        >
          <span
            aria-hidden
            className={cn(
              "inline-block size-4 rounded-full bg-card shadow-lift transition-transform duration-fast ease-standard",
              checked ? "translate-x-4" : "translate-x-0.5",
            )}
          />
        </button>
        <div className="flex min-w-0 flex-col gap-1">
          <label htmlFor="speak-switch" className="text-sm font-medium text-foreground">
            {c.label}
          </label>
          <p id="speak-switch-help" className="text-sm text-muted-foreground">
            {c.help}
          </p>
          {checked ? (
            <Link href={speakHref(null, "/settings")} className="w-fit text-sm text-foreground underline decoration-border-hover underline-offset-4 hover:decoration-current">
              {c.open}
            </Link>
          ) : null}
        </div>
      </div>
    </SettingsSection>
  );
}
