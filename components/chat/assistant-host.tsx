"use client";

import * as React from "react";

import { ChatPanel, useJobsmithChat } from "@/components/chat/chat-panel";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";

/**
 * The assistant and its thread. AppShell loads this file only once the panel
 * is first opened, so the chat libraries stay out of every page's first load
 * (tests/perf budgets the board's JavaScript). It stays mounted after that,
 * closed or open, so the thread lasts while the person moves between pages.
 */
export default function AssistantHost({
  open,
  docked,
  pathname,
  onOpenChange,
}: {
  open: boolean;
  /** Wide enough to sit beside the page; null until the shell has measured. */
  docked: boolean | null;
  pathname: string;
  onOpenChange: (open: boolean) => void;
}) {
  const chat = useJobsmithChat();
  const inputRef = React.useRef<HTMLTextAreaElement>(null);
  const close = () => onOpenChange(false);

  return (
    <>
      {/* Docked beside the page on a wide screen: the same rounded, bordered
          surface as the page panel, held to the viewport height so its own
          thread scrolls rather than the page. */}
      {docked === true && open ? (
        <aside aria-label="Assistant" className="sticky top-0 flex h-dvh w-96 shrink-0 py-2 pe-2">
          <ChatPanel chat={chat} pathname={pathname} onClose={close} className="flex-1 overflow-hidden rounded-xl border" />
        </aside>
      ) : null}

      {/* Below the docking width it opens as a sheet from the right, with the
          same thread. */}
      <Sheet open={docked === false && open} onOpenChange={onOpenChange}>
        <SheetContent
          side="right"
          showCloseButton={false}
          initialFocus={inputRef}
          className="w-full gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md"
        >
          <SheetTitle className="sr-only">Assistant</SheetTitle>
          <ChatPanel chat={chat} pathname={pathname} onClose={close} inputRef={inputRef} className="h-full pb-safe" />
        </SheetContent>
      </Sheet>
    </>
  );
}
