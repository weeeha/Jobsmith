"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { feedHref, DEFAULT_FEED_QUERY, FEED_GROUPS, FEED_MINS, QUERY_MAX_CHARS, type FeedQuery } from "@/lib/feed/query";
import { GROUP_LABELS, MIN_LABELS, MODE_LABELS } from "@/lib/feed/messages";
import type { FeedSourceOption } from "@/lib/feed/list";
import { WORK_MODES, type WorkMode } from "@/lib/pipeline/values";
import { cn } from "@/lib/utils";

// The draft's quiet filter chips: the fill tint at rest, a raised white chip when on.
const CHIP =
  "inline-flex h-7 items-center gap-1 rounded-md bg-surface-fill px-2.5 text-sm font-medium whitespace-nowrap text-foreground transition duration-fast ease-standard outline-none active:translate-y-px motion-reduce:active:translate-y-0 hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-card aria-pressed:shadow-lift aria-pressed:ring-1 aria-pressed:ring-border dark:aria-pressed:bg-surface-tertiary dark:aria-pressed:shadow-none dark:aria-pressed:ring-0";

export function sourcesLabel(selected: readonly string[], sources: readonly FeedSourceOption[]): string {
  if (selected.length === 0) return "All sources";
  if (selected.length === 1) return sources.find((s) => s.id === selected[0])?.label ?? "1 source";
  return `${selected.length} sources`;
}

// True when any filter differs from the defaults (the view and an open item do not count).
export function hasActiveFilters(query: FeedQuery): boolean {
  return (
    query.q !== "" ||
    query.min !== DEFAULT_FEED_QUERY.min ||
    query.group !== DEFAULT_FEED_QUERY.group ||
    query.sources.length > 0 ||
    query.modes.length > 0 ||
    query.misses !== DEFAULT_FEED_QUERY.misses
  );
}

// Search, the dropdown chips and the toggles. Every choice is a link (the URL holds it), so a
// filtered view can be bookmarked; the search applies on Enter.
export function FeedFilters({ query, sources, threshold }: { query: FeedQuery; sources: FeedSourceOption[]; threshold: number }) {
  const router = useRouter();
  const id = React.useId();
  const go = (overrides: Partial<FeedQuery>) => router.push(feedHref(query, { ...overrides, cursor: 0, item: null }), { scroll: false });
  const toggleMode = (mode: WorkMode) =>
    go({ modes: query.modes.includes(mode) ? query.modes.filter((m) => m !== mode) : [...query.modes, mode] });
  const toggleSource = (sourceId: string) =>
    go({ sources: query.sources.includes(sourceId) ? query.sources.filter((s) => s !== sourceId) : [...query.sources, sourceId] });

  return (
    <div role="search" aria-label="Filter the feed" data-slot="feed-filters" className="flex flex-wrap items-center gap-1.5">
      <form
        className="relative min-w-44 flex-none basis-64"
        onSubmit={(event) => {
          event.preventDefault();
          const value = String(new FormData(event.currentTarget).get("q") ?? "").trim();
          go({ q: value });
        }}
      >
        <label htmlFor={`${id}-q`} className="sr-only">
          Search titles and companies
        </label>
        <Search aria-hidden="true" className="pointer-events-none absolute top-1.5 left-2 size-4 text-text-tertiary" />
        <input
          id={`${id}-q`}
          key={query.q}
          name="q"
          type="search"
          defaultValue={query.q}
          maxLength={QUERY_MAX_CHARS}
          placeholder="Search titles and companies"
          className="h-7 w-full rounded-md bg-surface-fill pr-2.5 pl-7.5 text-sm outline-none transition-colors duration-fast ease-standard placeholder:text-text-tertiary focus:bg-card focus:ring-1 focus:ring-border-control focus:ring-inset"
        />
      </form>

      <DropdownMenu>
        <DropdownMenuTrigger className={CHIP} aria-label={`Fit score: ${scoreLabel(query.min, threshold)}`}>
          {scoreLabel(query.min, threshold)}
          <ChevronDown aria-hidden="true" className="size-3.5 text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" sideOffset={4}>
          <DropdownMenuRadioGroup value={query.min} onValueChange={(value) => go({ min: value as FeedQuery["min"] })}>
            {FEED_MINS.map((value) => (
              <DropdownMenuRadioItem key={value} value={value}>
                {scoreLabel(value, threshold)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      {sources.length > 1 ? (
        <DropdownMenu>
          <DropdownMenuTrigger className={CHIP} aria-label={`Sources: ${sourcesLabel(query.sources, sources)}`}>
            <span className="max-w-48 truncate">{sourcesLabel(query.sources, sources)}</span>
            <ChevronDown aria-hidden="true" className="size-3.5 text-muted-foreground" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" sideOffset={4}>
            {sources.map((source) => (
              <DropdownMenuCheckboxItem
                key={source.id}
                checked={query.sources.includes(source.id)}
                onCheckedChange={() => toggleSource(source.id)}
              >
                {source.label}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}

      <DropdownMenu>
        <DropdownMenuTrigger className={CHIP} aria-label={`Group: ${GROUP_LABELS[query.group]}`}>
          {GROUP_LABELS[query.group]}
          <ChevronDown aria-hidden="true" className="size-3.5 text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" sideOffset={4}>
          <DropdownMenuRadioGroup value={query.group} onValueChange={(value) => go({ group: value as FeedQuery["group"] })}>
            {FEED_GROUPS.map((value) => (
              <DropdownMenuRadioItem key={value} value={value}>
                {GROUP_LABELS[value]}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      <div role="group" aria-label="Work mode" className="flex gap-1.5">
        {WORK_MODES.map((mode) => (
          <button
            key={mode}
            type="button"
            aria-pressed={query.modes.includes(mode)}
            onClick={() => toggleMode(mode)}
            className={cn(CHIP, !query.modes.includes(mode) && "text-muted-foreground")}
          >
            {MODE_LABELS[mode]}
          </button>
        ))}
      </div>

      {query.view === "review" ? (
        <button
          type="button"
          aria-pressed={query.misses === "show"}
          onClick={() => go({ misses: query.misses === "show" ? "hide" : "show" })}
          className={cn(CHIP, query.misses !== "show" && "text-muted-foreground")}
        >
          {query.misses === "show" ? <Check aria-hidden="true" className="size-3.5" /> : null}
          Show jobs that miss my filters
        </button>
      ) : null}

      {hasActiveFilters(query) ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="ms-auto"
          onClick={() => router.push(feedHref({ ...DEFAULT_FEED_QUERY, view: query.view, layout: query.layout }), { scroll: false })}
        >
          Clear all
        </Button>
      ) : null}
    </div>
  );
}

function scoreLabel(min: FeedQuery["min"], threshold: number): string {
  return min === "threshold" ? `${MIN_LABELS.threshold} (${threshold})` : MIN_LABELS[min];
}
