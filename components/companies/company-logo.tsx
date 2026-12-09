"use client";

import * as React from "react";
import Image from "next/image";

import { initials } from "@/lib/initials";
import { cn } from "@/lib/utils";

/**
 * Sizes from the look-and-feel draft: 20px inline in a meta line, 24px beside
 * a group heading, 40px on a card, 56px at the head of a profile or dialog,
 * and 64px standing on a company card's cover band (about 110px in the
 * Spacious style, which is why its px is the larger of the two).
 * The corner radius grows with the tile (4, 6, 8, 12px), and the monogram
 * never goes under 12px. At 20px a two-letter monogram does not fit at 12px
 * ("MW" is about 22px wide in Geist semibold), so the smallest tile shows one
 * letter.
 */
export const COMPANY_LOGO_SIZES = {
  xs: { box: "size-5 rounded-sm text-xs", px: 20, letters: 1 },
  sm: { box: "size-6 rounded-md text-xs", px: 24, letters: 2 },
  md: { box: "size-10 rounded-lg text-sm", px: 40, letters: 2 },
  lg: { box: "size-14 rounded-well text-lg", px: 56, letters: 2 },
  xl: { box: "size-16 rounded-well text-xl spacious:size-22 spacious:rounded-2xl spacious:text-3xl", px: 112, letters: 2 },
} as const;

export type CompanyLogoSize = keyof typeof COMPANY_LOGO_SIZES;

/**
 * A company's logo on a white tile with a hairline, or its monogram (the
 * first letters of up to two words) on the fill tint when there is no logo
 * or the image fails to load. The one logo component in the app.
 *
 * Decorative by default, because a company name sits next to it almost
 * everywhere. Pass `label` where the tile stands alone and has to name the
 * company itself.
 */
export function CompanyLogo({
  name,
  src,
  size = "md",
  label,
  className,
}: {
  name: string;
  /** URL of the uploaded logo; the monogram shows without one. */
  src?: string | null;
  size?: CompanyLogoSize;
  /** Accessible name when the tile is not next to the company name ("Acme Robotics logo"). */
  label?: string;
  className?: string;
}) {
  // The URL that failed to load, so a replaced logo gets a fresh try, and the
  // URL that has loaded: until it has, the monogram shows, so a logo that is
  // still on its way is never a blank white square.
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null);
  const [loadedSrc, setLoadedSrc] = React.useState<string | null>(null);

  const { box, px, letters } = COMPANY_LOGO_SIZES[size];
  const named = label ? { role: "img" as const, "aria-label": label } : { "aria-hidden": true as const };
  const showImage = Boolean(src) && failedSrc !== src;
  const loaded = showImage && loadedSrc === src;

  return (
    <span
      data-slot="company-logo"
      data-size={size}
      data-fallback={showImage ? undefined : "monogram"}
      data-loaded={loaded ? "" : undefined}
      {...named}
      className={cn(
        "relative inline-flex flex-none items-center justify-center overflow-hidden",
        box,
        loaded ? "bg-card ring-1 ring-border ring-inset" : "bg-surface-fill font-semibold text-muted-foreground",
        className,
      )}
    >
      {loaded ? null : initials(name).slice(0, letters)}
      {showImage ? (
        // The bytes come from the user's own upload through the scoped asset
        // route; there is nothing for the image optimiser to do. The image
        // sits over the monogram and fades in once it has loaded.
        <Image
          src={src!}
          alt=""
          width={px}
          height={px}
          unoptimized
          onLoad={() => setLoadedSrc(src ?? null)}
          onError={() => setFailedSrc(src ?? null)}
          className={cn("absolute inset-0 size-full object-contain transition-opacity duration-fast ease-standard", loaded ? "opacity-100" : "opacity-0")}
        />
      ) : null}
    </span>
  );
}
