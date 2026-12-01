import Image from "next/image";

import { cn } from "@/lib/utils";

const SIZES = {
  sm: { box: "size-5 rounded-sm text-xs", px: 20 },
  md: { box: "size-10 rounded-lg text-sm", px: 40 },
  lg: { box: "size-14 rounded-xl text-lg", px: 56 },
} as const;

/**
 * A company's logo tile: the uploaded image, or the company's initials when
 * there is none. Decorative next to the company's name, so it is hidden from
 * screen readers; pass `label` where the tile stands alone.
 */
export function CompanyLogo({
  initials,
  src,
  size = "md",
  label,
  className,
}: {
  initials: string;
  src: string | null;
  size?: keyof typeof SIZES;
  label?: string;
  className?: string;
}) {
  const s = SIZES[size];
  const a11y = label ? { role: "img" as const, "aria-label": label } : { "aria-hidden": true as const };
  if (src) {
    return (
      <span {...a11y} className={cn("inline-flex shrink-0 items-center justify-center overflow-hidden bg-card ring-1 ring-border ring-inset", s.box, className)}>
        {/* The bytes come from the user's own upload through the scoped asset
            route; there is nothing for the image optimiser to do. */}
        <Image src={src} alt="" width={s.px} height={s.px} unoptimized className="size-full object-contain" />
      </span>
    );
  }
  return (
    <span
      {...a11y}
      className={cn("inline-flex shrink-0 items-center justify-center bg-muted font-semibold text-muted-foreground", s.box, className)}
    >
      {initials}
    </span>
  );
}
