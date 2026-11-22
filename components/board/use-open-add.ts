"use client";

import * as React from "react";

/**
 * `/board?add=1` (where saving the welcome page lands) opens Add job once. The
 * desktop and phone boards are both mounted and one is hidden by CSS, so only
 * the one whose Add job button is on screen opens, and the query is dropped so
 * a reload does not open it again.
 */
export function useOpenAddFromLink(
  wanted: boolean,
  button: React.RefObject<HTMLButtonElement | null>,
  open: (value: boolean) => void,
) {
  React.useEffect(() => {
    if (!wanted) return;
    const el = button.current;
    if (!el || el.getClientRects().length === 0) return;
    open(true);
    window.history.replaceState(null, "", "/board");
    // Runs once per mount: the wish is a one-time landing, not state to follow.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
