"use client";

import * as React from "react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Monitor, Moon, Rows2, Rows4, Sun } from "lucide-react";

import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";

import { Kbd, KbdGroup } from "./kbd";
import { initials } from "@/lib/initials";

/**
 * Account Menu — Avatar menu with the appearance choices inline
 *
 * Spec: docs/design-system/component-specs.md#b8-account-menu
 * States: theme-segments · style-segments · accent-segments · background-swatches · shortcut-hints
 *
 * - Identity block on top, sign-out last, separated by rules — conventional
 *   order, not reinvented here.
 * - Appearance (theme, and optionally style and accent) sits in the menu as
 *   rows of segments, never a submenu or a dialog: it changes often, and a
 *   person should see every choice at once (Jobsmith, 2026-12-05).
 * - Each row uses the menu's own radio primitive (real `menuitemradio`
 *   semantics). Background options use the standalone Radio primitive styled
 *   as swatches, because a swatch's "checked" state needs to be a border/ring,
 *   not the menu radio's built-in filled-background indicator.
 */

interface AccountMenuUser {
  name: string;
  email: string;
  avatarUrl?: string;
}

interface AccountMenuItem {
  label: string;
  icon?: React.ReactNode;
  /** Rendered as a KbdGroup — a row that has a shortcut must show it. */
  shortcut?: string[];
  onSelect?: () => void;
  variant?: "default" | "destructive";
}

interface AccountMenuThemeOption {
  value: string;
  label: string;
  /** Leads the label in its segment: an icon, or a colour swatch for an accent. */
  icon?: React.ReactNode;
}

interface AccountMenuBackgroundOption {
  value: string;
  label: string;
  /**
   * Semantic bg-* class(es) only — no hex, no palette classes, no raw OKLCH.
   * Include the same token under the `data-checked:` (and, if it should hold
   * in dark mode, `dark:data-checked:`) variant so the swatch keeps its own
   * color once selected, overriding the primitive's default filled-primary
   * checked state, e.g. "bg-chart-1 data-checked:bg-chart-1".
   */
  swatchClassName: string;
}

interface AccountMenuProps extends Omit<React.ComponentProps<"div">, "onSelect"> {
  user: AccountMenuUser;
  items?: AccountMenuItem[];
  theme: string;
  onThemeChange: (value: string) => void;
  themes?: AccountMenuThemeOption[];
  /** The Style row (Compact, Spacious) renders only when both this and `onDensityChange` are supplied. */
  density?: string;
  onDensityChange?: (value: string) => void;
  densities?: AccountMenuThemeOption[];
  /** The Accent colour row renders only when both this and `onAccentChange` are supplied. */
  accent?: string;
  onAccentChange?: (value: string) => void;
  accents?: AccountMenuThemeOption[];
  /** Background swatches render only when both this and `onBackgroundChange` are supplied. */
  background?: string;
  onBackgroundChange?: (value: string) => void;
  backgrounds?: AccountMenuBackgroundOption[];
  onSignOut: () => void;
  signOutLabel?: string;
  signOutShortcut?: string[];
  /** A credit balance line under the identity block; Jobsmith hosted only. */
  balance?: { text: string; tone: "normal" | "warning" };
  /** Which side of the trigger the menu opens on; a top-bar trigger opens it below. */
  menuSide?: "right" | "bottom";
}

const DEFAULT_THEMES: AccountMenuThemeOption[] = [
  { value: "light", label: "Light", icon: <Sun /> },
  { value: "dark", label: "Dark", icon: <Moon /> },
  { value: "system", label: "System", icon: <Monitor /> },
];

const DEFAULT_DENSITIES: AccountMenuThemeOption[] = [
  { value: "compact", label: "Compact", icon: <Rows4 /> },
  { value: "spacious", label: "Spacious", icon: <Rows2 /> },
];

/** A swatch shows each accent's own colour, whichever accent is current. */
function AccentSwatch({ className }: { className: string }) {
  return <span aria-hidden="true" className={cn("size-3 shrink-0 rounded-full", className)} />;
}

const DEFAULT_ACCENTS: AccountMenuThemeOption[] = [
  { value: "black", label: "Black", icon: <AccentSwatch className="bg-foreground" /> },
  { value: "orange", label: "Orange", icon: <AccentSwatch className="bg-brand-mark" /> },
  { value: "blue", label: "Blue", icon: <AccentSwatch className="bg-[var(--info-600)] dark:bg-[var(--info-400)]" /> },
];

const DEFAULT_BACKGROUNDS: AccountMenuBackgroundOption[] = [
  {
    value: "default",
    label: "Default",
    swatchClassName: "bg-chart-1 data-checked:bg-chart-1 dark:data-checked:bg-chart-1",
  },
  {
    value: "slate",
    label: "Slate",
    swatchClassName: "bg-chart-2 data-checked:bg-chart-2 dark:data-checked:bg-chart-2",
  },
  {
    value: "stone",
    label: "Stone",
    swatchClassName: "bg-chart-3 data-checked:bg-chart-3 dark:data-checked:bg-chart-3",
  },
  {
    value: "forest",
    label: "Forest",
    swatchClassName: "bg-chart-4 data-checked:bg-chart-4 dark:data-checked:bg-chart-4",
  },
  {
    value: "ink",
    label: "Ink",
    swatchClassName: "bg-chart-5 data-checked:bg-chart-5 dark:data-checked:bg-chart-5",
  },
];

function AccountMenuAvatar({ user, className }: { user: AccountMenuUser; className?: string }) {
  return (
    <span
      data-slot="account-menu-avatar"
      aria-hidden="true"
      className={cn(
        "bg-muted text-foreground flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full text-xs font-medium",
        className,
      )}
    >
      {user.avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={user.avatarUrl} alt="" className="size-full object-cover" />
      ) : (
        initials(user.name)
      )}
    </span>
  );
}

function AccountMenuShortcutHint({ keys }: { keys: string[] }) {
  return (
    // `ms-auto`, not `ml-auto` — a logical property in a component that has no
    // business naming a physical side. Measured, and worth being honest about:
    // the swap changes nothing today, because the row's label is `flex-1` and
    // absorbs the free space this margin would otherwise take, so the hint
    // already lands at the logical end in both directions. It matters the day
    // that `flex-1` moves.
    <KbdGroup data-slot="account-menu-shortcut" aria-hidden="true" className="ms-auto">
      {keys.map((key, i) => (
        <Kbd key={`${i}-${key}`}>{key}</Kbd>
      ))}
    </KbdGroup>
  );
}

/**
 * One labelled row of segments: the menu's radio group laid out like a
 * segmented control. The check indicator is hidden; the raised segment is
 * the selected one, and aria-checked carries it for assistive tech.
 */
function AccountMenuSegments({
  label,
  slot,
  value,
  onValueChange,
  options,
}: {
  label: string;
  slot: string;
  value: string;
  onValueChange: (value: string) => void;
  options: AccountMenuThemeOption[];
}) {
  return (
    <DropdownMenuRadioGroup
      value={value}
      onValueChange={(next) => onValueChange(next as string)}
      data-slot={`${slot}-group`}
      className="px-1 pb-1.5"
    >
      {/* DropdownMenuLabel (Menu.GroupLabel) needs the radio group as an
          ancestor for its context, so it sits inside the group. */}
      <DropdownMenuLabel className="px-0.5">{label}</DropdownMenuLabel>
      <div
        className="bg-muted grid gap-0.5 rounded-lg p-0.5"
        style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      >
        {options.map((option) => (
          <DropdownMenuRadioItem
            key={option.value}
            value={option.value}
            data-slot={`${slot}-item`}
            className="text-muted-foreground data-checked:bg-background data-checked:text-foreground justify-center gap-1.5 rounded-md px-1.5 py-1.5 data-checked:shadow-sm [&_[data-slot=dropdown-menu-radio-item-indicator]]:hidden"
          >
            {option.icon}
            <span className="truncate">{option.label}</span>
          </DropdownMenuRadioItem>
        ))}
      </div>
    </DropdownMenuRadioGroup>
  );
}

function AccountMenu({
  user,
  items = [],
  theme,
  onThemeChange,
  themes = DEFAULT_THEMES,
  density,
  onDensityChange,
  densities = DEFAULT_DENSITIES,
  accent,
  onAccentChange,
  accents = DEFAULT_ACCENTS,
  background,
  onBackgroundChange,
  backgrounds = DEFAULT_BACKGROUNDS,
  onSignOut,
  signOutLabel = "Sign out",
  signOutShortcut,
  balance,
  menuSide = "right",
  className,
  ...props
}: AccountMenuProps) {
  return (
    <div data-slot="account-menu" className={cn("inline-flex", className)} {...props}>
      <DropdownMenu>
        <DropdownMenuTrigger
          data-slot="account-menu-trigger"
          render={
            <button
              type="button"
              aria-label={`Account menu for ${user.name}`}
              className="focus-visible:ring-ring rounded-full outline-none focus-visible:ring-2"
            />
          }
        >
          <AccountMenuAvatar user={user} />
        </DropdownMenuTrigger>

        {/* The popup animates through `data-open:animate-in` /
            `data-closed:animate-out`, and the registry's usual bare
            `motion-reduce:animate-none` is inert against it: Tailwind compiles
            both to a single class of specificity, and emits the plain
            `motion-reduce:` block before the `data-*` variants, so `animation:
            enter` wins the tie. Restating the variant sorts after it and wins.
            See CONTINUE.md §9 — this component is on that list. */}
        <DropdownMenuContent side={menuSide} align="end" sideOffset={12} className="w-72 motion-reduce:data-open:animate-none motion-reduce:data-closed:animate-none">
          {/* Identity block on top — conventional order, do not reinvent it. */}
          <div data-slot="account-menu-identity" className="flex items-center gap-2 px-1.5 py-1.5">
            <AccountMenuAvatar user={user} />
            <div className="flex min-w-0 flex-col">
              <span data-slot="account-menu-name" className="truncate text-sm font-medium">
                {user.name}
              </span>
              <span data-slot="account-menu-email" className="text-muted-foreground truncate text-xs">
                {user.email}
              </span>
            </div>
          </div>

          {balance ? (
            <div
              data-slot="account-menu-balance"
              data-tone={balance.tone}
              className={cn(
                "px-1.5 pb-1 text-xs",
                balance.tone === "warning" ? "text-destructive" : "text-muted-foreground",
              )}
            >
              {balance.text}
            </div>
          ) : null}

          {items.length > 0 ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                {items.map((item) => (
                  <DropdownMenuItem
                    key={item.label}
                    data-slot="account-menu-item"
                    variant={item.variant}
                    onClick={item.onSelect}
                  >
                    {item.icon}
                    <span className="flex-1">{item.label}</span>
                    {/* A row that has a shortcut must show it, or the shortcut is
                        never learned. */}
                    {item.shortcut ? <AccountMenuShortcutHint keys={item.shortcut} /> : null}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            </>
          ) : null}

          <DropdownMenuSeparator />

          {/* Appearance sits in the menu itself, as rows of segments, not in a
              submenu or a dialog: it is changed often, and seeing all three
              choices at once is the point. Each row is the menu's own radio
              group (real `menuitemradio` semantics); a radio item does not
              close the menu, so several can be changed in one visit. */}
          <AccountMenuSegments
            label="Theme"
            slot="account-menu-theme"
            value={theme}
            onValueChange={onThemeChange}
            options={themes}
          />
          {density !== undefined && onDensityChange ? (
            <AccountMenuSegments
              label="Style"
              slot="account-menu-density"
              value={density}
              onValueChange={onDensityChange}
              options={densities}
            />
          ) : null}
          {accent !== undefined && onAccentChange ? (
            <AccountMenuSegments
              label="Accent colour"
              slot="account-menu-accent"
              value={accent}
              onValueChange={onAccentChange}
              options={accents}
            />
          ) : null}

          {/* Background swatches have no backing state unless a consumer
              supplies both props: rendering them without a handler would be
              a control with no effect. */}
          {background !== undefined && onBackgroundChange ? (
            <>
              {/* The standalone Radio primitive has no Menu.Group context, so
                  its heading is a plain label matching DropdownMenuLabel's
                  visual style rather than the Menu-bound component. */}
              <div
                data-slot="account-menu-background-heading"
                className="text-muted-foreground px-1.5 py-1 text-xs font-medium"
              >
                Background
              </div>
              <RadioGroup
                value={background}
                onValueChange={(value) => onBackgroundChange(value as string)}
                data-slot="account-menu-background-group"
                className="flex w-auto flex-wrap gap-2 px-1.5 py-1"
              >
                {backgrounds.map((option) => (
                  <RadioGroupItem
                    key={option.value}
                    value={option.value}
                    // Swatches convey selection by colour alone unless named:
                    // the accessible name carries the label the eye can't.
                    aria-label={option.label}
                    data-slot="account-menu-background-swatch"
                    className={cn("size-6 border-2", option.swatchClassName)}
                  />
                ))}
              </RadioGroup>
            </>
          ) : null}

          <DropdownMenuSeparator />

          {/* Sign-out last, separated by a rule — conventional order. */}
          <DropdownMenuItem data-slot="account-menu-sign-out" variant="destructive" onClick={onSignOut}>
            <span className="flex-1">{signOutLabel}</span>
            {signOutShortcut ? <AccountMenuShortcutHint keys={signOutShortcut} /> : null}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

export { AccountMenu };
export type {
  AccountMenuProps,
  AccountMenuUser,
  AccountMenuItem,
  AccountMenuThemeOption,
  AccountMenuBackgroundOption,
};
