import Link from "next/link";

import { cn } from "@/lib/utils";

/** Where a company's profile opens: the Companies page with its panel. */
export function companyHref(companyId: string): string {
  return `/companies?company=${companyId}`;
}

/**
 * A company's name wherever a row or card shows it, as a link to its profile
 * (design rule: a company name is always clickable). It keeps the colour and
 * weight of the text around it and underlines on hover and keyboard focus.
 * Inside a card whose title is a stretched link it sits above that link
 * (`relative z-10`), so the two are siblings and never nested. A row with no
 * company id (a Feed item from a source that names no company) renders the
 * name as plain text.
 */
export function CompanyLink({
  companyId,
  name,
  className,
  draggable,
}: {
  companyId: string | null;
  name: string;
  className?: string;
  /** False inside a draggable board card, so a drag on the name moves the card. */
  draggable?: boolean;
}) {
  if (!companyId) return <span className={className}>{name}</span>;
  return (
    <Link
      href={companyHref(companyId)}
      draggable={draggable}
      className={cn(
        "relative z-10 rounded-sm underline-offset-4 outline-none hover:underline focus-visible:underline focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      {name}
    </Link>
  );
}
