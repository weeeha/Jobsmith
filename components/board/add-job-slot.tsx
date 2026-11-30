"use client";

import * as React from "react";
import { createPortal } from "react-dom";

/**
 * Puts the board's "Add job" button in the page header, next to the title,
 * instead of on a row of its own above the columns.
 *
 * The button stays owned by the board that opens it. The desktop board and
 * the phone board each keep their own dialog, open state and button ref
 * (focus falls back to that ref after a close, and `/board?add=1` checks it
 * is on screen). Each board renders its button into the header through a
 * portal. Because the portal leaves the board's own `hidden md:flex` or
 * `md:hidden` wrapper, the button carries the same breakpoint class itself.
 */
type SlotContext = { target: HTMLElement | null; setTarget: (el: HTMLElement | null) => void };

const AddJobSlotContext = React.createContext<SlotContext | null>(null);

export function AddJobSlotProvider({ children }: { children: React.ReactNode }) {
  const [target, setTarget] = React.useState<HTMLElement | null>(null);
  const value = React.useMemo(() => ({ target, setTarget }), [target]);
  return <AddJobSlotContext.Provider value={value}>{children}</AddJobSlotContext.Provider>;
}

/** The header spot the boards render their button into. */
export function AddJobSlot({ className }: { className?: string }) {
  const ctx = React.useContext(AddJobSlotContext);
  return <div ref={ctx?.setTarget} className={className} />;
}

/**
 * The header slot element, or null before it mounts or without a provider.
 * A board reads it so it re-renders once its portaled button exists.
 */
export function useAddJobSlotTarget(): HTMLElement | null {
  return React.useContext(AddJobSlotContext)?.target ?? null;
}

/**
 * Renders `button` into the header slot when the page has one, or in place
 * (right-aligned on its own row, as before) when the board is rendered
 * without a provider, as in component tests.
 */
export function AddJobButtonPortal({ children }: { children: React.ReactNode }) {
  const ctx = React.useContext(AddJobSlotContext);
  if (ctx === null) return <div className="flex items-center justify-end">{children}</div>;
  if (ctx.target === null) return null;
  return createPortal(children, ctx.target);
}
