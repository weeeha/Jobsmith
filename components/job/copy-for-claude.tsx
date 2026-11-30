"use client";

import * as React from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useAnnounce } from "@/components/live-announcer";
import { claudeBriefAction } from "@/app/(app)/jobs/[slug]/claude-actions";

const COPIED_MS = 2000;

class BriefError extends Error {}

/**
 * Puts one block on the clipboard: an ask for the current tab, the job's
 * context document and the resume, ready to paste into a Claude chat.
 *
 * The text comes from a server action, so the clipboard write happens after
 * a network round trip. Safari only allows a write inside the click's own
 * task, so the write starts at once with a ClipboardItem whose content is the
 * pending text; browsers without ClipboardItem wait for the text and use
 * writeText.
 */
export function CopyForClaude({ slug, tab }: { slug: string; tab: string }) {
  const announce = useAnnounce();
  const [state, setState] = React.useState<"idle" | "pending" | "copied">("idle");

  React.useEffect(() => {
    if (state !== "copied") return;
    const timer = window.setTimeout(() => setState("idle"), COPIED_MS);
    return () => window.clearTimeout(timer);
  }, [state]);

  async function handleClick() {
    setState("pending");
    const text = claudeBriefAction(slug, tab).then((result) => {
      if (!result.ok) throw new BriefError(result.message);
      return result.data.text;
    });
    try {
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
        const blob = text.then((value) => new Blob([value], { type: "text/plain" }));
        await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
      } else {
        await navigator.clipboard.writeText(await text);
      }
      setState("copied");
      announce("Copied the job context. Paste it into Claude.");
    } catch (error) {
      setState("idle");
      if (error instanceof BriefError) {
        toast.error(error.message);
        return;
      }
      // A refused or unsupported clipboard write copies nothing; the toast
      // is the way forward.
      console.error("copy context failed", error);
      toast.error("Could not copy. Try again, or use jobsmith context in a terminal.");
    }
  }

  return (
    <Button type="button" variant="outline" size="sm" disabled={state === "pending"} onClick={handleClick}>
      {state === "copied" ? (
        "Copied"
      ) : (
        <>
          {/* Shorter on a phone, where the full label squeezes the job title. */}
          <span className="sm:hidden">Copy for Claude</span>
          <span className="hidden sm:inline">Copy context for Claude</span>
        </>
      )}
    </Button>
  );
}
