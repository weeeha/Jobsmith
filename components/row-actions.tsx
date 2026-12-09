"use client";

import { Ellipsis } from "lucide-react";

import { CARD_ACTION_CLASS, CARD_ACTIONS_CLASS, ROW_ACTIONS_OPEN_CLASS } from "@/components/card-actions";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

/**
 * A list row's, card's or table row's actions (design rule: actions show on
 * hover, not on every row at rest). Put it inside an element with
 * `ROW_CLASS` (or the Card primitive, which has `group/card`).
 *
 * At rest the actions are invisible and take no pointer, but keep their
 * space, so nothing moves when they appear; they stay in the tab order, so
 * Tab reveals them. A menu of theirs that is open keeps them shown.
 *
 * On a touch screen there is no hover: with `menu` the inline actions hide
 * and a More button opens `menu` (DropdownMenuItems holding the same
 * actions); without `menu` (a row with one action) the action simply stays
 * visible.
 */
export function RowActions({
  label,
  children,
  menu,
  moreLabel,
  disabled,
  triggerProps,
  className,
  moreClassName,
}: {
  /** The group's accessible name, e.g. "Actions for Design Lead at Northwind". */
  label: string;
  /** The actions as a pointer and keyboard user sees them. */
  children: React.ReactNode;
  /** The same actions as menu items, for touch. Omit for a single action. */
  menu?: React.ReactNode;
  /** The More button's accessible name. Defaults to "More actions" plus the label's subject. */
  moreLabel?: string;
  disabled?: boolean;
  /** Extra attributes for the More button (e.g. a data hook for focus recovery). */
  triggerProps?: Record<string, string | boolean | undefined>;
  className?: string;
  moreClassName?: string;
}) {
  return (
    <>
      <div
        role="group"
        aria-label={label}
        className={cn(
          "relative z-10 flex shrink-0 items-center gap-2",
          menu ? CARD_ACTIONS_CLASS : CARD_ACTION_CLASS,
          ROW_ACTIONS_OPEN_CLASS,
          className,
        )}
      >
        {children}
      </div>
      {menu ? (
        <div className={cn("relative z-10 hidden pointer-coarse:flex", moreClassName)}>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="touch"
                  disabled={disabled}
                  aria-label={moreLabel ?? label.replace(/^Actions for/, "More actions for")}
                  {...triggerProps}
                />
              }
            >
              <Ellipsis aria-hidden className="size-4" />
              More
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="min-w-44">
              {menu}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ) : null}
    </>
  );
}
