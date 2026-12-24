"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

import { addSourceAction, type SourceActionState } from "@/app/(app)/feed/sources/actions";
import { useAnnounce } from "@/components/live-announcer";
import { NativeSelect } from "@/components/native-select";
import { FieldRow } from "@/components/super-ai/field-row";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { submitViaTransition } from "@/lib/forms/submit";
import { REMOTEOK_TAGS, REMOTIVE_CATEGORIES, SEARCH_COUNTRIES, SEARCH_QUERY_MAX, SOURCE_KIND_LABELS } from "@/lib/feed/values";

type Kind = "jsearch" | "rss" | "remotive" | "remoteok";
const KINDS: Kind[] = ["rss", "remotive", "remoteok"];

const words = (slug: string) => slug.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());

export function AddSourceDialog({ canSearch }: { canSearch: boolean }) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button type="button" size="sm" onClick={() => setOpen(true)}>
        Add source
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <AddSourceForm canSearch={canSearch} onClose={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}

function AddSourceForm({ canSearch, onClose }: { canSearch: boolean; onClose: () => void }) {
  const router = useRouter();
  const [state, formAction, pending] = React.useActionState<SourceActionState, FormData>(addSourceAction, undefined);
  const [kind, setKind] = React.useState<Kind>(canSearch ? "jsearch" : "rss");
  const announce = useAnnounce();
  const urlRef = React.useRef<HTMLInputElement>(null);
  const submitRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    if (state === undefined) return;
    if (state.ok) {
      announce(state.data.message);
      router.refresh();
      return;
    }
    if (state.fieldErrors?.url) urlRef.current?.focus();
    else submitRef.current?.focus();
  }, [state, announce, router]);

  if (state?.ok) {
    return (
      <div className="flex flex-col gap-4">
        <DialogHeader>
          <DialogTitle>Source added</DialogTitle>
          <DialogDescription>{state.data.message}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" onClick={onClose}>
            Done
          </Button>
        </DialogFooter>
      </div>
    );
  }

  const urlError = state?.ok === false ? state.fieldErrors?.url : undefined;
  return (
    <form onSubmit={(event) => submitViaTransition(event, formAction)} noValidate className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Add a source</DialogTitle>
        <DialogDescription>Roles from job boards and feeds show on Feed beside your tracked companies, with a fit score.</DialogDescription>
      </DialogHeader>
      {state?.ok === false && !urlError ? (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      ) : null}
      <div className="flex flex-col gap-3">
        <FieldRow label="Kind">
          {(id) => (
            <NativeSelect id={id} name="kind" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
              {(canSearch ? (["jsearch", ...KINDS] as Kind[]) : KINDS).map((k) => (
                <option key={k} value={k}>
                  {SOURCE_KIND_LABELS[k]}
                </option>
              ))}
            </NativeSelect>
          )}
        </FieldRow>
        {kind === "rss" ? (
          <>
            <FieldRow label="Feed link" error={urlError} hint="An RSS or Atom feed of job postings.">
              {(id, describedBy) => (
                <Input id={id} ref={urlRef} type="url" name="url" placeholder="https://" aria-describedby={describedBy} aria-invalid={Boolean(urlError)} />
              )}
            </FieldRow>
            <FieldRow label="Name (optional)">{(id) => <Input id={id} name="label" maxLength={80} autoComplete="off" />}</FieldRow>
          </>
        ) : kind === "jsearch" ? (
          <>
            <FieldRow label="Search for" hint="Roles from Google for Jobs, such as product designer in Toronto. Checked once a day.">
              {(id, describedBy) => <Input id={id} name="query" maxLength={SEARCH_QUERY_MAX} autoComplete="off" aria-describedby={describedBy} />}
            </FieldRow>
            <FieldRow label="Country">
              {(id) => (
                <NativeSelect id={id} name="country" defaultValue="ca">
                  {Object.entries(SEARCH_COUNTRIES).map(([code, name]) => (
                    <option key={code} value={code}>
                      {name}
                    </option>
                  ))}
                </NativeSelect>
              )}
            </FieldRow>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="remote" className="size-4 accent-primary" />
              Remote roles only
            </label>
          </>
        ) : kind === "remotive" ? (
          <FieldRow label="Category" hint="Roles show 'via Remotive' and link to the posting on Remotive. Checked every 12 hours.">
            {(id, describedBy) => (
              <NativeSelect id={id} name="category" defaultValue="design" aria-describedby={describedBy}>
                {REMOTIVE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {words(c)}
                  </option>
                ))}
              </NativeSelect>
            )}
          </FieldRow>
        ) : (
          <FieldRow label="Tag" hint="Roles show 'via Remote OK' and link to the posting on Remote OK. Checked every 12 hours.">
            {(id, describedBy) => (
              <NativeSelect id={id} name="tag" defaultValue="design" aria-describedby={describedBy}>
                {REMOTEOK_TAGS.map((t) => (
                  <option key={t} value={t}>
                    {words(t)}
                  </option>
                ))}
              </NativeSelect>
            )}
          </FieldRow>
        )}
      </div>
      <p role="status" className="text-sm text-muted-foreground">
        {pending ? "Reading the source. This takes a few seconds." : ""}
      </p>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
          Cancel
        </Button>
        <Button ref={submitRef} type="submit" disabled={pending}>
          Add source
        </Button>
      </DialogFooter>
    </form>
  );
}
