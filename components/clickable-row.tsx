"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

// Clicks on a row a stretched link cannot cover (a table
// row: its sticky first cell is a positioned box, so the title link's ::after
// stops at that cell). The row's title stays the one real link, for the
// keyboard and for screen readers; this hook makes a pointer click anywhere
// else on the row follow it.
//
// It leaves alone a click on anything interactive (another link, a button,
// a menu item, a form control), a click that ends a text selection, and a
// click that came from a portal (a menu or dialog the row opened), which
// React bubbles through the row but the DOM does not hold.
const INTERACTIVE = "a,button,input,select,textarea,label,summary,[role=menuitem],[role=button],[role=dialog]";

export function useRowClick(href: string) {
  const router = useRouter();
  return React.useCallback(
    (event: React.MouseEvent<HTMLElement>) => {
      const target = event.target as Element;
      if (event.button !== 0 || event.defaultPrevented) return;
      if (!event.currentTarget.contains(target)) return;
      if (target.closest(INTERACTIVE)) return;
      if (window.getSelection()?.toString()) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey) {
        window.open(href, "_blank", "noopener");
        return;
      }
      router.push(href);
    },
    [href, router],
  );
}

/**
 * A table row that opens `href` on a click anywhere in it (see `useRowClick`).
 * Its title cell still holds the real link, named "<role> at <company>".
 */
export function ClickableRow({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) {
  const onClick = useRowClick(href);
  return (
    <tr onClick={onClick} className={className}>
      {children}
    </tr>
  );
}
