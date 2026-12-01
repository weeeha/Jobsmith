"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

import { ModeTabs } from "@/components/super-ai/mode-tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/native-select";
import { feedHref, FEED_GROUPS, FEED_MINS, FEED_VIEWS, type FeedQuery } from "@/lib/feed/query";
import { GROUP_LABELS, MIN_LABELS, MODE_LABELS, VIEW_LABELS } from "@/lib/feed/messages";
import type { FeedSourceOption } from "@/lib/feed/list";
import { WORK_MODES } from "@/lib/pipeline/values";

// Views and grouping are tabs; the rest is a plain GET form, so a filter is a link that can be bookmarked.
export function FeedFilters({ query, sources, threshold }: { query: FeedQuery; sources: FeedSourceOption[]; threshold: number }) {
  const router = useRouter();
  const id = React.useId();
  return (
    <div data-slot="feed-filters" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <ModeTabs
          label="View"
          modes={FEED_VIEWS.map((value) => ({ value, label: VIEW_LABELS[value] }))}
          value={query.view}
          onValueChange={(value) => router.push(feedHref(query, { view: value as FeedQuery["view"], cursor: 0, item: null }))}
        />
        <ModeTabs
          label="Group by"
          modes={FEED_GROUPS.map((value) => ({ value, label: GROUP_LABELS[value] }))}
          value={query.group}
          onValueChange={(value) => router.push(feedHref(query, { group: value as FeedQuery["group"], cursor: 0, item: null }))}
        />
      </div>
      <form method="get" action="/feed" className="flex flex-wrap items-end gap-3" role="search" aria-label="Filter roles">
        {query.view !== "review" ? <input type="hidden" name="view" value={query.view} /> : null}
        {query.group !== "company" ? <input type="hidden" name="group" value={query.group} /> : null}
        <div className="flex min-w-48 flex-1 flex-col gap-1">
          <label htmlFor={`${id}-q`} className="text-xs font-medium text-muted-foreground">
            Search title or company
          </label>
          <Input id={`${id}-q`} name="q" type="search" defaultValue={query.q} maxLength={100} />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-min`} className="text-xs font-medium text-muted-foreground">
            Minimum score
          </label>
          <NativeSelect id={`${id}-min`} name="min" defaultValue={query.min}>
            {FEED_MINS.map((value) => (
              <option key={value} value={value}>
                {value === "threshold" ? `${MIN_LABELS[value]} (${threshold})` : MIN_LABELS[value]}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-mode`} className="text-xs font-medium text-muted-foreground">
            Work mode
          </label>
          <NativeSelect id={`${id}-mode`} name="mode" defaultValue={query.modes[0] ?? ""}>
            <option value="">Any</option>
            {WORK_MODES.map((value) => (
              <option key={value} value={value}>
                {MODE_LABELS[value]}
              </option>
            ))}
          </NativeSelect>
        </div>
        {sources.length > 1 ? (
          <fieldset className="flex flex-col gap-1">
            <legend className="text-xs font-medium text-muted-foreground">Sources</legend>
            <div className="flex max-w-md flex-wrap gap-x-3 gap-y-1">
              {sources.map((source) => (
                <label key={source.id} className="flex items-center gap-1.5 text-sm">
                  <input type="checkbox" name="source" value={source.id} defaultChecked={query.sources.includes(source.id)} />
                  <span className="break-words">{source.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}
        {query.view === "review" ? (
          <label className="flex items-center gap-1.5 pb-2 text-sm">
            <input type="hidden" name="misses" value="show" />
            <input type="checkbox" name="misses" value="hide" defaultChecked={query.misses === "hide"} />
            Hide jobs that miss my filters
          </label>
        ) : null}
        <Button type="submit" variant="outline">
          Apply
        </Button>
      </form>
    </div>
  );
}
