// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const push = vi.fn();
const loadSearchIndexAction = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/app/(app)/search-actions", () => ({ loadSearchIndexAction: () => loadSearchIndexAction() }));

import { SearchDialog } from "@/components/shell/search-dialog";

const INDEX = {
  jobs: [
    { slug: "staff", roleTitle: "Staff Product Designer", companyName: "Acme Robotics", stageLabel: "Interview", closed: false },
    { slug: "lead", roleTitle: "Design Lead", companyName: "Northwind", stageLabel: "Applied", closed: false },
  ],
  companies: [
    { id: "c1", name: "Acme Robotics", jobCount: 1 },
    { id: "c3", name: "Northwind", jobCount: 1 },
  ],
  pages: [],
};
const PAGES = [
  { id: "board", label: "Board", href: "/board" },
  { id: "feed", label: "Feed", href: "/feed" },
];

function Harness({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  return <SearchDialog open onOpenChange={onOpenChange} pages={PAGES} />;
}

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
beforeEach(() => {
  push.mockReset();
  loadSearchIndexAction.mockReset();
  loadSearchIndexAction.mockResolvedValue(INDEX);
});
afterEach(cleanup);

const options = () => screen.getAllByRole("option").map((option) => option.textContent);

describe("SearchDialog", () => {
  it("is a dialog named Search whose field controls the list, and lists jobs and companies before anything is typed", async () => {
    render(<Harness onOpenChange={vi.fn()} />);
    const dialog = screen.getByRole("dialog", { name: "Search" });
    const field = within(dialog).getByRole("combobox", { name: "Search jobs, companies and pages" });
    const list = await within(dialog).findByRole("listbox", { name: "Results" });
    expect(field.getAttribute("aria-controls")).toBe(list.id);
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(4));
    expect(options()).toEqual(["Staff Product Designer, Acme RoboticsInterview", "Design Lead, NorthwindApplied", "Acme Robotics1 job", "Northwind1 job"]);
    expect(within(list).getByRole("group", { name: "Jobs" })).toBeTruthy();
    expect(within(list).getByRole("group", { name: "Companies" })).toBeTruthy();
    expect(within(list).queryByRole("group", { name: "Pages" })).toBeNull();
  });

  it("filters as you type, marks the first result, and says so when nothing matches", async () => {
    render(<Harness onOpenChange={vi.fn()} />);
    await screen.findAllByRole("option");
    const field = screen.getByRole("combobox");
    fireEvent.change(field, { target: { value: "north" } });
    expect(options()).toEqual(["Design Lead, NorthwindApplied", "Northwind1 job"]);
    const first = screen.getAllByRole("option")[0];
    expect(first.getAttribute("aria-selected")).toBe("true");
    expect(field.getAttribute("aria-activedescendant")).toBe(first.id);

    fireEvent.change(field, { target: { value: "feed" } });
    expect(options()).toEqual(["Feed"]);

    fireEvent.change(field, { target: { value: "plumber" } });
    expect(screen.queryAllByRole("option")).toHaveLength(0);
    expect(screen.getByRole("status").textContent).toBe('Nothing matches "plumber".');
  });

  it("moves with the arrow keys, wraps, and Enter opens the marked result and closes the popup", async () => {
    const onOpenChange = vi.fn();
    render(<Harness onOpenChange={onOpenChange} />);
    await screen.findAllByRole("option");
    const field = screen.getByRole("combobox");
    fireEvent.keyDown(field, { key: "ArrowDown" });
    fireEvent.keyDown(field, { key: "ArrowDown" });
    expect(screen.getAllByRole("option").map((o) => o.getAttribute("aria-selected"))).toEqual(["false", "false", "true", "false"]);
    fireEvent.keyDown(field, { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/companies?company=c1");
    expect(onOpenChange).toHaveBeenCalledWith(false);

    fireEvent.keyDown(field, { key: "ArrowUp" });
    fireEvent.keyDown(field, { key: "ArrowUp" });
    fireEvent.keyDown(field, { key: "ArrowUp" });
    expect(screen.getAllByRole("option")[3].getAttribute("aria-selected")).toBe("true");
  });

  it("links each result, and a click closes the popup", async () => {
    const onOpenChange = vi.fn();
    render(<Harness onOpenChange={onOpenChange} />);
    const first = (await screen.findAllByRole("option"))[0];
    expect(first.getAttribute("href")).toBe("/jobs/staff");
    fireEvent.click(first);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("says when the list could not load, and Try again loads it", async () => {
    loadSearchIndexAction.mockRejectedValueOnce(new Error("offline"));
    render(<Harness onOpenChange={vi.fn()} />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Search could not load your jobs and companies.");
    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(4));
    expect(loadSearchIndexAction).toHaveBeenCalledTimes(2);
  });

  it("with no jobs or companies says where they come from", async () => {
    loadSearchIndexAction.mockResolvedValue({ jobs: [], companies: [], pages: [] });
    render(<Harness onOpenChange={vi.fn()} />);
    expect((await screen.findByText(/No jobs or companies yet/)).textContent).toContain("Add a job on the Board");
  });
});
