import { describe, expect, it } from "vitest";
import { unreadLabel, unreadText } from "@/lib/notify/bell";

describe("bell words", () => {
  it("unreadText is empty at 0, the number up to 9 and 9+ above", () => {
    expect(unreadText(0)).toBe("");
    expect(unreadText(3)).toBe("3");
    expect(unreadText(9)).toBe("9");
    expect(unreadText(10)).toBe("9+");
    expect(unreadText(250)).toBe("9+");
  });
  it("unreadLabel says the count", () => {
    expect(unreadLabel(0)).toBe("Notifications");
    expect(unreadLabel(1)).toBe("Notifications, 1 unread");
    expect(unreadLabel(3)).toBe("Notifications, 3 unread");
  });
});
