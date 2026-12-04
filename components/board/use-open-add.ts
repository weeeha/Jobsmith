"use client";

import * as React from "react";

import { useAddJobSlotTarget } from "@/components/board/add-job-slot";

/**
 * `/board?add=1` (where the tour's last step lands) opens Add job once. The
 * desktop and phone boards are both mounted and one is hidden by CSS, so only
 * the one whose Add job button is on screen opens, and the query is dropped so
 * a reload does not open it again.
 *
 * The button may not exist on the first render: in the page header it is
 * portaled into a slot that only exists after mount. So this waits until the
 * button is there, then decides once. The tour sends the user here from
 * `/board?tour=1`, the same page, so the board is already mounted: a link that
 * newly asks for Add job is decided again.
 */
export function useOpenAddFromLink(
  wanted: boolean,
  button: React.RefObject<HTMLButtonElement | null>,
  open: (value: boolean) => void,
) {
  const slot = useAddJobSlotTarget();
  const decided = React.useRef(false);
  React.useEffect(() => {
    if (!wanted) {
      decided.current = false;
      return;
    }
    if (decided.current) return;
    const el = button.current;
    if (!el) return;
    decided.current = true;
    if (el.getClientRects().length === 0) return;
    open(true);
    window.history.replaceState(null, "", "/board");
    // Re-runs once the header button is mounted (`slot`) and when a link newly
    // asks for Add job (`wanted`). `button` and `open` are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slot, wanted]);
}
