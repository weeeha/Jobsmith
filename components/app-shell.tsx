"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";

import { Ellipsis, MessageSquareText, Search } from "lucide-react";

import { AppTopbar } from "@/components/super-ai/app-topbar";
import { AccountMenu } from "@/components/super-ai/account-menu";
import { setLook, useLook, type Accent, type Density } from "@/lib/look";
import { Bell } from "@/components/notify/bell";
import { AppRail, RailAssistantButton, RailSearchButton, type RailItem } from "@/components/shell/app-rail";
import { ChatPanel, useJobsmithChat } from "@/components/chat/chat-panel";
import { filledIcon, outlineIcon } from "@/components/shell/rail-icons";
import { SearchDialog } from "@/components/shell/search-dialog";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { TooltipProvider } from "@/components/ui/tooltip";
import { clearOfflineData } from "@/lib/offline/clear";
import { cn } from "@/lib/utils";

export const NAV_ITEMS = [
  { id: "home", label: "Home", href: "/" },
  { id: "board", label: "Board", href: "/board" },
  { id: "reports", label: "Reports", href: "/reports" },
  { id: "companies", label: "Companies", href: "/companies" },
  { id: "feed", label: "Feed", href: "/feed" },
  { id: "library", label: "Library", href: "/library" },
  { id: "me", label: "Me", href: "/me" },
  { id: "preferences", label: "Preferences", href: "/preferences" },
  { id: "settings", label: "Settings", href: "/settings" },
];

// The phone bottom bar only has room for four slots. Three nav items are
// common enough to keep their own slot, chosen by id so a new item in the
// sidebar never displaces one; the rest sit behind the fourth slot's "More"
// sheet.
export const PHONE_TAB_IDS = ["home", "board", "companies"];
const PHONE_TAB_ITEMS = NAV_ITEMS.filter((item) => PHONE_TAB_IDS.includes(item.id));
const MORE_ITEMS = NAV_ITEMS.filter((item) => !PHONE_TAB_IDS.includes(item.id));

// The rail keeps Settings (and Admin) at its foot, as the draft does.
const RAIL_FOOT_IDS = ["admin", "settings"];

// A phone bar slot: icon over label, 44px at least, the current page in the
// foreground colour and medium weight (a weight step, not colour alone).
const PHONE_TAB_CLASS =
  "flex min-h-11 flex-col items-center justify-center gap-1 rounded-lg text-xs text-muted-foreground transition duration-fast ease-enter motion-safe:active:translate-y-px hover:text-foreground aria-[current=page]:font-medium aria-[current=page]:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const MORE_ITEM_CLASS =
  "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium text-text-primary transition duration-fast ease-enter motion-safe:active:translate-y-px hover:bg-surface-hover aria-[current=page]:bg-secondary";

const WIDE_QUERY = "(min-width: 48rem)";

function subscribeWide(onChange: () => void) {
  const query = window.matchMedia(WIDE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/**
 * True on a wide screen (the rail shows), false on a phone (the top bar and
 * bottom bar show), null while the server renders and during hydration. The
 * bell polls, so it is mounted once, in whichever of the two places shows.
 */
function useWideScreen(): boolean | null {
  return React.useSyncExternalStore(
    subscribeWide,
    () => window.matchMedia(WIDE_QUERY).matches,
    () => null,
  );
}

// From this width the assistant docks beside the page; below it, it opens as
// a sheet over the page, since a 24rem column would leave the page too narrow.
const DOCK_QUERY = "(min-width: 64rem)";

function subscribeDock(onChange: () => void) {
  const query = window.matchMedia(DOCK_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function useDockedAssistant(): boolean | null {
  return React.useSyncExternalStore(subscribeDock, () => window.matchMedia(DOCK_QUERY).matches, () => null);
}

// Whether the assistant is open is kept per device, like the look settings.
const ASSISTANT_OPEN_KEY = "jobsmith:assistant-open";

const assistantListeners = new Set<() => void>();
// Used when storage is off, so the button still works for this page view.
let assistantOpenInMemory = false;

function readAssistantOpen(): boolean {
  try {
    return window.localStorage.getItem(ASSISTANT_OPEN_KEY) === "1";
  } catch {
    // Storage can be off; the panel then lasts for this page view only.
    return assistantOpenInMemory;
  }
}

function subscribeAssistantOpen(onChange: () => void) {
  assistantListeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    assistantListeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

function setAssistantOpenStored(next: boolean) {
  assistantOpenInMemory = next;
  try {
    window.localStorage.setItem(ASSISTANT_OPEN_KEY, next ? "1" : "0");
  } catch {
    // Same as above: the in-memory value carries it.
  }
  for (const listener of assistantListeners) listener();
}

function useAssistantOpen(): [boolean, (open: boolean) => void] {
  const open = React.useSyncExternalStore(subscribeAssistantOpen, readAssistantOpen, () => false);
  return [open, setAssistantOpenStored];
}

export function AppShell({
  email,
  userHash,
  onSignOut,
  balance,
  isAdmin,
  children,
}: {
  email: string;
  /** The credit balance line for the account menu; null or absent when credits are off. */
  balance?: { text: string; tone: "normal" | "warning" } | null;
  /** Shows the Admin entry; only the owner's verified address gets it. */
  isAdmin?: boolean;
  /** The signed-in user's storage hash: what sign-out clears from this device. */
  userHash: string;
  onSignOut: () => void | Promise<void>;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const navItems = isAdmin ? [...NAV_ITEMS, { id: "admin", label: "Admin", href: "/admin" }] : NAV_ITEMS;
  const activeId = navItems.find((item) => pathname === item.href || (item.href !== "/" && pathname.startsWith(`${item.href}/`)))?.id;
  const moreItems = isAdmin ? [...MORE_ITEMS, { id: "admin", label: "Admin", href: "/admin" }] : MORE_ITEMS;
  const { theme, setTheme } = useTheme();
  const [moreOpen, setMoreOpen] = React.useState(false);
  const [searchOpen, setSearchOpen] = React.useState(false);

  // Cmd+K on a Mac, Ctrl+K elsewhere, opens and closes search from any page.
  React.useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((open) => !open);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  const isMoreActive = moreItems.some((item) => item.href === pathname || (item.id === "admin" && pathname.startsWith("/admin")));
  const wide = useWideScreen();
  const docked = useDockedAssistant();
  const [assistantOpen, setAssistantOpen] = useAssistantOpen();
  const chat = useJobsmithChat();
  const assistantInputRef = React.useRef<HTMLTextAreaElement>(null);

  // Saved jobs and queued marks leave this device before the session ends.
  // A failure to clear must never keep anyone signed in.
  const signOut = React.useCallback(async () => {
    await clearOfflineData(userHash).catch(() => undefined);
    await onSignOut();
  }, [userHash, onSignOut]);

  const look = useLook();
  const accountMenu = (className: string, menuSide?: "bottom") => (
    <AccountMenu
      user={{ name: email, email }}
      theme={theme ?? "system"}
      onThemeChange={setTheme}
      density={look.density}
      onDensityChange={(value) => setLook({ density: value as Density })}
      accent={look.accent}
      onAccentChange={(value) => setLook({ accent: value as Accent })}
      onSignOut={signOut}
      balance={balance ?? undefined}
      menuSide={menuSide}
      className={className}
    />
  );

  const railItems: RailItem[] = navItems.map((item) => ({ ...item, icon: outlineIcon(item.id), currentIcon: filledIcon(item.id) }));

  return (
    <TooltipProvider>
      <div className="flex min-h-dvh">
        <AppRail
          className="hidden md:flex"
          items={railItems.filter((item) => !RAIL_FOOT_IDS.includes(item.id))}
          footItems={railItems.filter((item) => RAIL_FOOT_IDS.includes(item.id))}
          activeId={activeId}
          search={<RailSearchButton open={searchOpen} onOpen={() => setSearchOpen(true)} />}
          assistant={<RailAssistantButton open={assistantOpen} onToggle={() => setAssistantOpen(!assistantOpen)} />}
          bell={wide === true ? <Bell placement="rail" /> : null}
          // The avatar and its focus ring take the rail's own pair, which stays
          // dark in both themes; the menu itself is portalled out of this
          // wrapper and keeps the popover colours. A phone has no rail, so its
          // menu lives in the top bar instead (one of the two at a time).
          account={
            wide === false
              ? null
              : accountMenu(
                  "[&_[data-slot=account-menu-avatar]]:bg-surface-rail-active [&_[data-slot=account-menu-avatar]]:text-text-on-rail [&_[data-slot=account-menu-trigger]]:focus-visible:ring-text-on-rail",
                )
          }
        />

        {/* min-w-0: this column is a flex item of the row above, and a flex
            item's default min-width is its content's min-content width. The
            board's own horizontally scrolling section would otherwise make
            the whole page scroll sideways instead of scrolling inside itself. */}
        <div className="flex min-w-0 flex-1 flex-col md:p-2">
          {/* The phone keeps a slim top bar: on a wide screen the rail holds
              the bell, and the phone has no rail. */}
          <AppTopbar className="bg-surface-panel px-4 md:hidden" context="document" title="Jobsmith"
            actions={
              wide === false ? (
                <>
                  <Button type="button" variant="ghost" size="icon" aria-label="Search" aria-haspopup="dialog" aria-expanded={searchOpen} onClick={() => setSearchOpen(true)}>
                    <Search aria-hidden="true" />
                  </Button>
                  <Button type="button" variant="ghost" size="icon" aria-label="Assistant" aria-pressed={assistantOpen} onClick={() => setAssistantOpen(!assistantOpen)}>
                    <MessageSquareText aria-hidden="true" />
                  </Button>
                  <Bell />
                  {/* p-1.5 around the 32px avatar makes the 44px touch target. */}
                  {accountMenu("[&_[data-slot=account-menu-trigger]]:p-1.5", "bottom")}
                </>
              ) : null
            }
          />
          {/* The page panel: the soft grey middle level of the three, one
              rounded, bordered surface beside the rail on a wide screen and
              the whole screen on a phone (a phone has no room for the grey
              backdrop). A column, so a page that wants the full height (the
              board's lanes) can take it. */}
          <main className="min-w-0 flex-1 bg-surface-panel pb-16 md:flex md:flex-col md:rounded-xl md:border md:pb-0">{children}</main>
        </div>

        {/* The assistant, docked beside the page on a wide screen: the same
            rounded, bordered surface as the page panel, held to the viewport
            height so its own thread scrolls rather than the page. */}
        {docked === true && assistantOpen ? (
          <aside aria-label="Assistant" className="sticky top-0 flex h-dvh w-96 shrink-0 py-2 pe-2">
            <ChatPanel chat={chat} pathname={pathname} onClose={() => setAssistantOpen(false)} className="flex-1 overflow-hidden rounded-xl border" />
          </aside>
        ) : null}
      </div>

      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 grid grid-cols-4 border-t border-border bg-card px-2 pt-2 pb-safe md:hidden"
      >
        {PHONE_TAB_ITEMS.map((item) => (
          <Link
            key={item.id}
            href={item.href}
            aria-current={item.href === pathname ? "page" : undefined}
            className={PHONE_TAB_CLASS}
          >
            {outlineIcon(item.id)}
            {item.label}
          </Link>
        ))}
        {/* A button, not a Link: it opens the sheet below rather than going
            anywhere itself, so it never carries aria-current="page" the way
            the three links above do. It still looks current while one of the
            sheet's own pages is open, through the same classes. */}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          className={cn(PHONE_TAB_CLASS, isMoreActive && "font-medium text-foreground")}
        >
          <Ellipsis aria-hidden className="size-5" />
          More
        </button>
      </nav>

      {/* Below the docking width the assistant opens as a sheet from the
          right. Its thread lives in the shell, so it survives the switch. */}
      <Sheet open={docked === false && assistantOpen} onOpenChange={setAssistantOpen}>
        <SheetContent side="right" showCloseButton={false} initialFocus={assistantInputRef} className="w-full gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md">
          <SheetTitle className="sr-only">Assistant</SheetTitle>
          <ChatPanel chat={chat} pathname={pathname} onClose={() => setAssistantOpen(false)} inputRef={assistantInputRef} className="h-full pb-safe" />
        </SheetContent>
      </Sheet>

      <SearchDialog open={searchOpen} onOpenChange={setSearchOpen} pages={navItems} />

      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent side="bottom">
          <SheetHeader>
            <SheetTitle>More</SheetTitle>
          </SheetHeader>
          <div className="flex flex-col gap-1 px-4 pb-4">
            {moreItems.map((item) => (
              <Link
                key={item.id}
                href={item.href}
                aria-current={item.href === pathname ? "page" : undefined}
                onClick={() => setMoreOpen(false)}
                className={MORE_ITEM_CLASS}
              >
                {outlineIcon(item.id)}
                {item.label}
              </Link>
            ))}
          </div>
        </SheetContent>
      </Sheet>
    </TooltipProvider>
  );
}
