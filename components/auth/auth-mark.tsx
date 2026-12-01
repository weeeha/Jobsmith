import Image from "next/image";

/**
 * The Jobsmith mark at the top of a signed-out panel. The ink of the light
 * mark is near-black, so dark mode swaps in the on-dark file; only one of the
 * two is ever displayed, so a screen reader hears "Jobsmith" once.
 */
export function AuthMark() {
  return (
    <>
      <Image src="/brand/mark.svg" alt="Jobsmith" width={32} height={32} unoptimized className="size-8 dark:hidden" />
      <Image src="/brand/mark-on-dark.svg" alt="Jobsmith" width={32} height={32} unoptimized className="hidden size-8 dark:block" />
    </>
  );
}

// The signed-out panel (the look-and-feel draft's Log in): one bordered
// surface, 400px wide, 32px of padding, sections 20px apart.
export const AUTH_PANEL_CLASS = "flex w-full max-w-100 flex-col gap-5 rounded-xl border bg-card p-8 text-sm text-card-foreground shadow-card";

export const AUTH_TITLE_CLASS = "text-xl leading-7 font-semibold";
