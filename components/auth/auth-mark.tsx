/**
 * The Jobsmith mark at the top of a signed-out panel, drawn inline: the
 * signed-out pages cannot load /brand/* (the session gate covers it), and
 * inline the J follows the text colour in both themes. The bar is the
 * logo-only brand orange.
 */
export function AuthMark() {
  return (
    <svg viewBox="0 0 100 100" role="img" aria-label="Jobsmith" className="size-8">
      <path
        className="fill-foreground"
        d="M30 12 H88 V30 H70 V62 C70 80 56 92 38 92 C22 92 10 82 10 66 H30 C30 73 34 76 39 76 C46 76 50 72 50 62 V30 H30 Z"
      />
      <rect className="fill-brand-mark" x="30" y="12" width="58" height="18" rx="2" />
    </svg>
  );
}

// The signed-out panel (the look-and-feel draft's Log in): one bordered
// surface, 400px wide, 32px of padding, sections 20px apart.
export const AUTH_PANEL_CLASS = "flex w-full max-w-100 flex-col gap-5 rounded-xl border bg-card p-8 text-sm text-card-foreground shadow-card";

export const AUTH_TITLE_CLASS = "text-xl leading-7 font-semibold";
