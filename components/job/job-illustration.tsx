"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { FallbackBand } from "@/components/job/fallback-band";
import {
  makeDefaultStyleAction,
  newSceneAction,
  redrawIllustrationAction,
  setIllustrationStyleAction,
} from "@/app/(app)/jobs/[slug]/actions";
import { fallbackPalette } from "@/lib/illustrate/band";
import type { Scene } from "@/lib/illustrate/scene";
import { ILLUSTRATION_STYLES, STYLE_LABELS, type IllustrationStatus, type IllustrationStyle } from "@/lib/illustrate/values";

// While a drawing is pending the page asks the server again every 5 seconds,
// at most 72 times (6 minutes: an image run takes up to 5 minutes plus the
// scene step), then leaves the band as it is.
const POLL_EVERY_MS = 5_000;
const POLL_LIMIT = 72;

const DRAWING_OFF = "Drawing is not turned on for this install.";
const DRAWING_CAPPED = "You have reached today's drawing limit. Try again tomorrow.";
const DRAWING_FAILED = "Could not start the drawing. Try again.";

function isStyle(value: unknown): value is IllustrationStyle {
  return typeof value === "string" && (ILLUSTRATION_STYLES as readonly string[]).includes(value);
}

interface JobIllustrationProps {
  opportunityId: string;
  opportunitySlug: string;
  /** The style shown: the job's own choice, else the user's default. */
  style: IllustrationStyle;
  /** The row's status for that style, or null when there is no row (nothing drawn, or drawing is off). */
  status: IllustrationStatus | null;
  /** A pending row whose run is long dead: Redraw and New scene take it over. */
  stale?: boolean;
  /** The row's started-at in milliseconds: names one run, so polling restarts when a redraw takes the row over. */
  startedAt?: number | null;
  /** The row's updated-at in milliseconds, set whenever the row has an image: the cache key of the image address. */
  imageVersion: number | null;
  scene: Scene | null;
  companyName: string;
  /** A closed job keeps its picture but cannot start a new drawing. */
  readOnly?: boolean;
  /** The existing job header: it fills the title card. */
  children: React.ReactNode;
}

/** What the page loads for the band: everything JobHeader does not already know. */
export type JobIllustrationData = Omit<
  JobIllustrationProps,
  "opportunityId" | "companyName" | "readOnly" | "children"
>;

export function JobIllustration({
  opportunityId,
  opportunitySlug,
  style,
  status,
  startedAt = null,
  imageVersion,
  scene,
  companyName,
  readOnly = false,
  children,
}: JobIllustrationProps) {
  const { refresh } = useRouter();
  const [shownStyle, setShownStyle] = React.useOptimistic(style);
  const [, startTransition] = React.useTransition();
  // A row keeps its last good image while a redraw is pending or after one failed.
  const src =
    imageVersion !== null
      ? `/jobs/${opportunitySlug}/illustration?style=${style}&v=${imageVersion}`
      : null;
  // Which run (style, status, startedAt) polling gave up on, so the note shows only for it.
  const [gaveUpOn, setGaveUpOn] = React.useState<string | null>(null);
  const pollKey = `${style}:${status}:${startedAt}`;
  const [brokenSrc, setBrokenSrc] = React.useState<string | null>(null);
  const showImage = src !== null && brokenSrc !== src;
  const imageRef = React.useRef<HTMLImageElement>(null);

  // A server-rendered image can fail before React attaches onError (WebKit
  // often loads it first), so the error is read off the element on mount too.
  React.useEffect(() => {
    const img = imageRef.current;
    if (img && src && img.complete && img.naturalWidth === 0) setBrokenSrc(src);
  }, [src]);

  React.useEffect(() => {
    if (status !== "pending") return;
    let ticks = 0;
    const timer = setInterval(() => {
      ticks += 1;
      if (ticks > POLL_LIMIT) {
        clearInterval(timer);
        setGaveUpOn(pollKey);
        return;
      }
      refresh();
    }, POLL_EVERY_MS);
    return () => clearInterval(timer);
  }, [status, pollKey, refresh]);

  function handleStyleChange(next: unknown[]) {
    const picked = next[0];
    if (!isStyle(picked) || picked === style || readOnly) return;
    startTransition(async () => {
      setShownStyle(picked);
      try {
        const result = await setIllustrationStyleAction(opportunityId, picked);
        if (!result.ok) {
          toast.error(result.message);
          return;
        }
        refresh();
      } catch (error) {
        console.error("style change failed", error);
        toast.error("Could not switch the style. Try again.");
      }
    });
  }

  return (
    <div
      className="flex flex-col gap-3"
      data-slot="job-illustration"
    >
      <div className="flex flex-col md:relative">
        <div
          data-testid="job-band"
          className="aspect-video overflow-hidden rounded-t-xl bg-muted sm:aspect-[var(--band-ratio)] md:min-h-60 md:rounded-xl"
          style={{ "--band-ratio": "4.5 / 1" } as React.CSSProperties}
        >
          {showImage ? (
            // A private, per-user route: it cannot go through the image optimiser, and the
            // address already carries its own cache version.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              ref={imageRef}
              src={src}
              alt={scene ? `Illustration: ${scene.metaphor}` : ""}
              className="size-full object-cover"
              style={{ objectPosition: "center 45%" }}
              onError={() => setBrokenSrc(src)}
            />
          ) : (
            <FallbackBand palette={fallbackPalette(scene, companyName)} />
          )}
        </div>
        {/* Stacked under the band below md; over its bottom right from md up, where the band is
            at least 240 px tall (min-h-60, since the side navigation narrows the column) and the
            title is clamped to two lines. */}
        <div
          data-testid="job-title-card"
          className="rounded-b-xl border border-t-0 border-border bg-background p-4 md:absolute md:right-5 md:bottom-5 md:max-w-sm md:rounded-xl md:border-t"
        >
          {children}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="text-sm text-muted-foreground" id={`style-label-${opportunityId}`}>
          Style
        </span>
        <ToggleGroup
          aria-labelledby={`style-label-${opportunityId}`}
          variant="outline"
          size="sm"
          spacing={1}
          className="flex-wrap"
          value={[shownStyle]}
          onValueChange={handleStyleChange}
          disabled={readOnly}
        >
          {ILLUSTRATION_STYLES.map((key) => (
            <ToggleGroupItem
              key={key}
              value={key}
              className="aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background hover:aria-pressed:bg-foreground hover:aria-pressed:text-background"
            >
              {STYLE_LABELS[key]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {status === "pending" ? (
          <span role="status" className="text-sm text-muted-foreground">
            {gaveUpOn === pollKey ? "Still drawing. Reload to check again." : "Drawing"}
          </span>
        ) : null}
      </div>
    </div>
  );
}

interface IllustrationMenuItemsProps {
  opportunityId: string;
  style: IllustrationStyle;
  status: IllustrationStatus | null;
  stale?: boolean;
  readOnly?: boolean;
}

function startedMessage(status: string): string | null {
  if (status === "off") return DRAWING_OFF;
  if (status === "capped") return DRAWING_CAPPED;
  return null;
}

/** The three illustration items of the header's "Job actions" menu. */
export function IllustrationMenuItems({ opportunityId, style, status, stale = false, readOnly = false }: IllustrationMenuItemsProps) {
  const { refresh } = useRouter();
  const pending = status === "pending" && !stale;

  function run(start: () => Promise<{ ok: true; data: { status: string } } | { ok: false; message: string }>) {
    React.startTransition(async () => {
      try {
        const result = await start();
        if (!result.ok) {
          toast.error(result.message);
          return;
        }
        const note = startedMessage(result.data.status);
        if (note) toast.info(note);
        refresh();
      } catch (error) {
        console.error("illustration action failed", error);
        toast.error(DRAWING_FAILED);
      }
    });
  }

  function handleMakeDefault() {
    React.startTransition(async () => {
      try {
        const result = await makeDefaultStyleAction(style);
        if (!result.ok) {
          toast.error(result.message);
          return;
        }
        toast.success(`${STYLE_LABELS[style]} is now your default style.`);
      } catch (error) {
        console.error("make default failed", error);
        toast.error("Could not save your default style. Try again.");
      }
    });
  }

  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuItem
        disabled={readOnly || pending}
        onClick={() => run(() => redrawIllustrationAction(opportunityId, style))}
      >
        Redraw
      </DropdownMenuItem>
      <DropdownMenuItem disabled={readOnly || pending} onClick={() => run(() => newSceneAction(opportunityId))}>
        New scene
      </DropdownMenuItem>
      <DropdownMenuItem onClick={handleMakeDefault}>Make this my default</DropdownMenuItem>
    </>
  );
}
