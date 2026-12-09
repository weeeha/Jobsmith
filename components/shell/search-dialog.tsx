"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Briefcase, Building2, Search } from "lucide-react";

import { loadSearchIndexAction } from "@/app/(app)/search-actions";
import { outlineIcon } from "@/components/shell/rail-icons";
import { Kbd } from "@/components/super-ai/kbd";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { flatResults, searchResults, type SearchIndex, type SearchPage, type SearchResult } from "@/lib/search";

const GROUPS = [
  { id: "jobs", label: "Jobs" },
  { id: "companies", label: "Companies" },
  { id: "pages", label: "Pages" },
] as const;

/**
 * The search popup: one field over a list of the user's jobs, companies and
 * the app's pages. Opened from the rail's search button, the phone top bar,
 * or Cmd/Ctrl+K. Arrow keys move through the list, Enter opens the marked
 * result, Escape or a click outside closes it.
 *
 * The list is loaded when the popup opens and kept for the next time, so a
 * second opening shows results at once and refreshes behind them.
 */
export function SearchDialog({ open, onOpenChange, pages }: { open: boolean; onOpenChange: (open: boolean) => void; pages: SearchPage[] }) {
  const [index, setIndex] = React.useState<SearchIndex | null>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Anchored near the top, with a results area of fixed height: the popup does not jump as the list changes. */}
      <DialogContent showCloseButton={false} className="top-24 translate-y-0 gap-0 overflow-hidden p-0 max-sm:top-4 sm:max-w-140">
        <DialogTitle className="sr-only">Search</DialogTitle>
        <DialogDescription className="sr-only">Find one of your jobs, a company or a page.</DialogDescription>
        {open ? <SearchBody index={index} onLoaded={setIndex} pages={pages} onClose={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function SearchBody({
  index,
  onLoaded,
  pages,
  onClose,
}: {
  index: SearchIndex | null;
  onLoaded: (index: SearchIndex) => void;
  pages: SearchPage[];
  onClose: () => void;
}) {
  const router = useRouter();
  const listId = React.useId();
  const [query, setQuery] = React.useState("");
  const [active, setActive] = React.useState(0);
  const [failed, setFailed] = React.useState(false);
  const [attempt, setAttempt] = React.useState(0);

  React.useEffect(() => {
    let live = true;
    loadSearchIndexAction()
      .then((loaded) => {
        if (!live) return;
        setFailed(false);
        onLoaded(loaded);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [attempt, onLoaded]);

  const groups = React.useMemo(() => (index ? searchResults(index, pages, query) : null), [index, pages, query]);
  const flat = groups ? flatResults(groups) : [];
  const marked = flat[Math.min(active, flat.length - 1)];
  const optionId = (result: SearchResult) => `${listId}-${result.key}`;

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (flat.length === 0) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next = (Math.min(active, flat.length - 1) + (event.key === "ArrowDown" ? 1 : -1) + flat.length) % flat.length;
      setActive(next);
      document.getElementById(optionId(flat[next]))?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter" && marked) {
      event.preventDefault();
      onClose();
      router.push(marked.href);
    }
  }

  return (
    <>
      <div className="flex items-center gap-3 border-b px-4">
        <Search aria-hidden="true" className="size-4 flex-none text-muted-foreground" />
        {/* The field holds focus for as long as the popup is open, so its caret is the focus mark. */}
        <input
          type="text"
          role="combobox"
          aria-label="Search jobs, companies and pages"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={marked ? optionId(marked) : undefined}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          autoFocus
          placeholder="Search jobs, companies, pages"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          className="h-12 min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground"
        />
        <Kbd>Esc</Kbd>
      </div>

      <div id={listId} role="listbox" aria-label="Results" className="h-80 overflow-y-auto p-2">
        {groups === null ? (
          failed ? (
            <div role="alert" className="flex flex-col items-start gap-2 px-2 py-3">
              <p className="text-foreground">Search could not load your jobs and companies.</p>
              <Button type="button" variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>
                Try again
              </Button>
            </div>
          ) : (
            <div aria-label="Loading results" role="status" className="flex flex-col gap-1 pt-8">
              {[0, 1, 2, 3, 4].map((row) => (
                <div key={row} className="flex min-h-10 items-center gap-3 px-2">
                  <Skeleton className="size-4 flex-none rounded-sm" />
                  <Skeleton className="h-4 flex-1" />
                </div>
              ))}
            </div>
          )
        ) : flat.length === 0 ? (
          <p role="status" className="px-2 py-3 text-muted-foreground">
            {query.trim() ? `Nothing matches "${query.trim()}".` : "No jobs or companies yet. Add a job on the Board and it shows up here."}
          </p>
        ) : (
          GROUPS.map((group) => {
            const results = groups[group.id];
            if (results.length === 0) return null;
            const headingId = `${listId}-${group.id}`;
            return (
              <div key={group.id} role="group" aria-labelledby={headingId} className="pb-1">
                <p id={headingId} className="flex h-8 items-center px-2 text-xs font-medium text-muted-foreground">
                  {group.label}
                </p>
                {results.map((result) => (
                  <Link
                    key={result.key}
                    id={optionId(result)}
                    role="option"
                    aria-selected={result === marked}
                    href={result.href}
                    tabIndex={-1}
                    onClick={onClose}
                    onMouseMove={() => {
                      const at = flat.indexOf(result);
                      if (at !== active) setActive(at);
                    }}
                    className="flex min-h-10 items-center gap-3 rounded-lg px-2 text-sm text-foreground outline-none transition-colors duration-fast ease-standard aria-selected:bg-surface-hover"
                  >
                    <span aria-hidden="true" className="flex size-5 flex-none items-center justify-center text-muted-foreground [&_svg]:size-4">
                      {result.kind === "job" ? <Briefcase /> : result.kind === "company" ? <Building2 /> : outlineIcon(result.key.replace(/^page-/, ""))}
                    </span>
                    <span className="min-w-0 flex-1 truncate">
                      <span className="font-medium">{result.title}</span>
                      {result.detail ? <span className="text-muted-foreground">{`, ${result.detail}`}</span> : null}
                    </span>
                    {result.note ? <span className="flex-none text-xs text-muted-foreground">{result.note}</span> : null}
                  </Link>
                ))}
              </div>
            );
          })
        )}
      </div>
    </>
  );
}
