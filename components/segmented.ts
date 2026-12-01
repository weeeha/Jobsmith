// The look-and-feel draft's segmented switch, for a ToggleGroup in app code:
// a tinted track, the pressed item raised as a white pill on a soft shadow
// (dark: one surface step up, no shadow). The same
// classes as the vendored ModeTabs (components/super-ai/mode-tabs.tsx), which
// cannot import from app code. The pressed hairline is an inset ring, so the
// focus ring still shows on a pressed item.
export const SEGMENTED_GROUP_CLASS = "w-fit flex-wrap gap-0.5 rounded-lg bg-surface-fill p-0.75";

export const SEGMENTED_ITEM_CLASS =
  "h-7 gap-1.5 rounded-md px-2.5 text-muted-foreground transition duration-base ease-standard hover:bg-transparent hover:text-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-lift dark:aria-pressed:bg-surface-tertiary dark:aria-pressed:shadow-none";
