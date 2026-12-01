// @vitest-environment jsdom
import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { useOpenAddFromLink } from "@/components/board/use-open-add";

function Probe({ wanted, visible, open }: { wanted: boolean; visible: boolean; open: (v: boolean) => void }) {
  const ref = React.useRef<HTMLButtonElement>(null);
  React.useLayoutEffect(() => {
    // jsdom has no layout, so the button reports a box only when this says so.
    if (ref.current) ref.current.getClientRects = () => (visible ? ([{}] as unknown as DOMRectList) : ([] as unknown as DOMRectList));
  }, [visible]);
  useOpenAddFromLink(wanted, ref, open);
  return <button ref={ref}>Add job</button>;
}

describe("useOpenAddFromLink", () => {
  it("opens Add job once on the visible board and drops the query", () => {
    window.history.replaceState(null, "", "/board?add=1");
    const open = vi.fn();
    render(<Probe wanted visible open={open} />);
    expect(open).toHaveBeenCalledWith(true);
    expect(window.location.pathname + window.location.search).toBe("/board");
  });

  it("does nothing on the hidden board or when not asked", () => {
    const hidden = vi.fn();
    render(<Probe wanted visible={false} open={hidden} />);
    expect(hidden).not.toHaveBeenCalled();
    const idle = vi.fn();
    render(<Probe wanted={false} visible open={idle} />);
    expect(idle).not.toHaveBeenCalled();
  });
});
