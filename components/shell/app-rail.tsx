"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { MessageSquareText, Search } from "lucide-react";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { RAIL_ITEM_CLASS } from "@/components/shell/rail-classes";
import { Kbd } from "@/components/super-ai/kbd";
import { cn } from "@/lib/utils";

export interface RailItem {
  id: string;
  label: string;
  href: string;
  icon: React.ReactNode;
  /** The filled form of the icon, shown while this item is the current page. */
  currentIcon: React.ReactNode;
}

/**
 * The desktop navigation rail from the look-and-feel draft: 64px, dark in
 * both themes, icons with the page name as an accessible name and a tooltip.
 * The mark goes Home; search and the main items sit at the top and Settings,
 * the bell and the account menu at the foot.
 */
export function AppRail({
  items,
  footItems,
  activeId,
  search,
  assistant,
  bell,
  account,
  className,
}: {
  items: RailItem[];
  footItems: RailItem[];
  activeId: string | undefined;
  /** The search button (RailSearchButton), first under the mark. */
  search?: React.ReactNode;
  /** The assistant panel's toggle (RailAssistantButton), under search. */
  assistant?: React.ReactNode;
  /** The notification bell; null until the shell knows it is on a wide screen. */
  bell: React.ReactNode;
  account: React.ReactNode;
  className?: string;
}) {
  return (
    <nav
      aria-label="Main"
      className={cn("sticky top-0 h-dvh w-16 shrink-0 flex-col items-center gap-1 bg-surface-rail py-3", className)}
    >
      <Link
        href="/"
        aria-label="Jobsmith, go to Home"
        className="mb-2 flex size-11 items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-on-rail"
      >
        <Image src="/brand/mark-on-dark.svg" alt="" width={26} height={26} unoptimized />
      </Link>
      {search}
      {assistant}
      {items.map((item) => (
        <RailLink key={item.id} item={item} current={item.id === activeId} />
      ))}
      <div className="flex-1" />
      {bell}
      {footItems.map((item) => (
        <RailLink key={item.id} item={item} current={item.id === activeId} />
      ))}
      <div className="mt-1">{account}</div>
    </nav>
  );
}

function RailLink({ item, current }: { item: RailItem; current: boolean }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Link
            href={item.href}
            aria-label={item.label}
            aria-current={current ? "page" : undefined}
            className={RAIL_ITEM_CLASS}
          />
        }
      >
        {current ? item.currentIcon : item.icon}
      </TooltipTrigger>
      <TooltipContent side="right">{item.label}</TooltipContent>
    </Tooltip>
  );
}

/**
 * The rail's search button: opens the search popup. Its tooltip also names
 * the keyboard shortcut.
 */
export function RailSearchButton({ open, onOpen }: { open: boolean; onOpen: () => void }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={<button type="button" aria-label="Search" aria-haspopup="dialog" aria-expanded={open} onClick={onOpen} className={RAIL_ITEM_CLASS} />}
      >
        <Search aria-hidden="true" className="size-5" />
      </TooltipTrigger>
      <TooltipContent side="right" className="flex items-center gap-2">
        Search
        <ShortcutHint />
      </TooltipContent>
    </Tooltip>
  );
}

// Rendered only while the tooltip is open, in the browser, so reading the platform here is safe.
function ShortcutHint() {
  const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent);
  return <Kbd>{mac ? "\u2318K" : "Ctrl K"}</Kbd>;
}

/**
 * The rail's assistant button: opens and closes the chat panel on the right.
 * aria-pressed, not aria-expanded: the panel sits beside the page rather than
 * popping over it.
 */
export function RailAssistantButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label="Assistant"
            aria-pressed={open}
            onClick={onToggle}
            className={cn(RAIL_ITEM_CLASS, "aria-pressed:bg-surface-rail-active aria-pressed:text-text-on-rail")}
          />
        }
      >
        <MessageSquareText aria-hidden="true" className="size-5" />
      </TooltipTrigger>
      <TooltipContent side="right">{open ? "Close assistant" : "Assistant"}</TooltipContent>
    </Tooltip>
  );
}
