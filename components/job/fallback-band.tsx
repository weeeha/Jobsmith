import * as React from "react";

import { cn } from "cn";

interface FallbackBandProps {
  /** Three colours, back to front: sky, middle ground, foreground. */
  palette: readonly [string, string, string];
  className?: string;
}

/**
 * The drawn stand-in for an illustration: soft horizontal bands in the
 * scene's palette with a little grain, made in code so the page never waits
 * on an image. Decorative only and carries no text, so the palette does not
 * need to meet a contrast ratio; the title sits on its own solid card.
 */
export function FallbackBand({ palette, className }: FallbackBandProps) {
  const grainId = `grain-${React.useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  return (
    <svg
      data-testid="fallback-band"
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 320 100"
      preserveAspectRatio="none"
      className={cn("block size-full", className)}
    >
      <defs>
        <filter id={grainId} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
      </defs>
      <rect width="320" height="100" fill={palette[0]} />
      <path d="M0 52 C70 38 130 66 200 50 S290 42 320 52 V100 H0 Z" fill={palette[1]} />
      <path d="M0 74 C60 64 120 84 190 72 S280 66 320 74 V100 H0 Z" fill={palette[2]} />
      <rect width="320" height="100" filter={`url(#${grainId})`} opacity="0.14" />
    </svg>
  );
}
