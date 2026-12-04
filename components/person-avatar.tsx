"use client";

import * as React from "react";
import Image from "next/image";

import { initials } from "@/lib/initials";
import { cn } from "@/lib/utils";

/**
 * 24px in a dense row, 32px in a list, 48px at the head of a profile. Text
 * stays at 12px or larger, so the 24px circle shows one initial: two wide
 * letters ("MW", about 22px) would touch its curved edge.
 */
export const PERSON_AVATAR_SIZES = {
  sm: { box: "size-6 text-xs", px: 24, letters: 1 },
  md: { box: "size-8 text-sm", px: 32, letters: 2 },
  lg: { box: "size-12 text-base", px: 48, letters: 2 },
} as const;

export type PersonAvatarSize = keyof typeof PERSON_AVATAR_SIZES;

/**
 * A person's photo in a circle, or their initials on the fill tint when there
 * is no photo or it fails to load. Initials, not a silhouette, so a person
 * without a photo looks like a company without a logo (design review S11).
 *
 * Decorative by default, because the person's name sits next to it. Pass
 * `label` where the circle stands alone.
 */
export function PersonAvatar({
  name,
  src,
  size = "md",
  label,
  className,
}: {
  name: string;
  /** URL of the uploaded photo; the initials show without one. */
  src?: string | null;
  size?: PersonAvatarSize;
  /** Accessible name when the avatar is not next to the person's name. */
  label?: string;
  className?: string;
}) {
  // The URL that failed to load, so a new photo gets a fresh try.
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null);

  const { box, px, letters } = PERSON_AVATAR_SIZES[size];
  const named = label ? { role: "img" as const, "aria-label": label } : { "aria-hidden": true as const };
  const showImage = Boolean(src) && failedSrc !== src;

  return (
    <span
      data-slot="person-avatar"
      data-size={size}
      data-fallback={showImage ? undefined : "initials"}
      {...named}
      className={cn(
        "inline-flex flex-none items-center justify-center overflow-hidden rounded-full bg-surface-fill font-medium text-muted-foreground",
        box,
        className,
      )}
    >
      {showImage ? (
        <Image
          src={src!}
          alt=""
          width={px}
          height={px}
          unoptimized
          onError={() => setFailedSrc(src ?? null)}
          className="size-full object-cover"
        />
      ) : (
        initials(name).slice(0, letters)
      )}
    </span>
  );
}
