import Link from "next/link";

import { SWITCH_TRACK_CLASS, switchLinkClass } from "@/components/funnel/window-toggle";

/** A segmented switch whose options are links, so the choice lives in the address. */
export function LinkSwitch({
  label,
  options,
  current,
}: {
  label: string;
  options: { value: string; label: string; href: string }[];
  current: string;
}) {
  return (
    <nav aria-label={label} className={SWITCH_TRACK_CLASS}>
      {options.map((option) => (
        <Link
          key={option.value}
          href={option.href}
          scroll={false}
          aria-current={option.value === current ? "true" : undefined}
          className={switchLinkClass(option.value === current)}
        >
          {option.label}
        </Link>
      ))}
    </nav>
  );
}
