"use client";

import * as React from "react";

import { DateFields, formatRange, newestFirst } from "@/components/me/experience-editor";
import { ProposalCard, useFill } from "@/components/me/fill-review";
import { newKey, EditBar, Field, SectionCard, useSaveMe, useSectionForm } from "@/components/me/section-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isMeEmpty, ME_LIMITS, type MeDoc, type MeEducation } from "@/lib/me/doc";

const nameOf = (e: MeEducation) => (e.detail ? `${e.detail} at ${e.school}` : e.school);

export function EducationView({ education, onEdit, onRemove, busy }: { education: MeEducation[]; onEdit?: (id: string) => void; onRemove?: (e: MeEducation) => void; busy?: boolean }) {
  return (
    <ol className="flex flex-col">
      {newestFirst(education).map((e) => (
        <li key={e.id} className="flex flex-col gap-1 border-t py-3 first:border-t-0 first:pt-0 last:pb-0">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
            <h3 className="min-w-0 flex-1 basis-64 text-sm font-medium wrap-anywhere">{e.detail || e.school}</h3>
            <time className="text-xs whitespace-nowrap text-muted-foreground">{formatRange(e.start, e.end)}</time>
          </div>
          {e.detail ? <p className="text-muted-foreground wrap-anywhere">{e.school}</p> : null}
          {onEdit || onRemove ? (
            <div className="flex gap-1 pt-1">
              {onEdit ? (
                <Button variant="ghost" size="sm" disabled={busy} aria-label={`Edit ${nameOf(e)}`} onClick={() => onEdit(e.id)}>
                  Edit
                </Button>
              ) : null}
              {onRemove ? (
                <Button variant="ghost" size="sm" disabled={busy} aria-label={`Remove ${nameOf(e)}`} onClick={() => onRemove(e)}>
                  Remove
                </Button>
              ) : null}
            </div>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

type Row = { key: string; id?: string; school: string; detail: string; start: string; end: string };

/** Edits entries. With `only` it shows one by id, or "new" for one empty entry appended; the rest is sent unchanged. */
export function EducationEditor({ me, only, adding, onClose }: { me: MeDoc; only?: string; adding: boolean; onClose: (saved: boolean) => void }) {
  const blank = (): Row => ({ key: newKey(), school: "", detail: "", start: "", end: "" });
  const [rows, setRows] = React.useState<Row[]>(() => {
    const existing = me.education.map((e) => ({ key: newKey(), id: e.id, school: e.school, detail: e.detail, start: e.start, end: e.end ?? "" }));
    return adding || only === "new" || existing.length === 0 ? [...existing, blank()] : existing;
  });
  const form = useSectionForm("education", onClose);
  const shown = rows.map((r, i) => ({ r, i })).filter(({ r }) => only === undefined || (only === "new" ? r.id === undefined : r.id === only));
  const set = (key: string, patch: Partial<Row>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const fieldError = (i: number, name: string) => form.fields[`education.${i}.${name}`];

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void form.submit({
          education: rows.map((r) => ({
            ...(r.id ? { id: r.id } : {}),
            school: r.school.trim(),
            detail: r.detail.trim(),
            start: r.start.trim(),
            end: r.end.trim() === "" ? null : r.end.trim(),
          })),
        });
      }}
    >
      {form.fields.education ? <p className="text-sm text-destructive">{form.fields.education}</p> : null}
      {shown.map(({ r, i }) => (
        <fieldset key={r.key} className="flex flex-col gap-3 border-t pt-4 first:border-t-0 first:pt-0">
          <legend className="text-sm font-medium">Education {i + 1}</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="School" error={fieldError(i, "school")}>
              {(props) => <Input {...props} value={r.school} maxLength={ME_LIMITS.school} onChange={(e) => set(r.key, { school: e.target.value })} />}
            </Field>
            <Field label="Degree or course" error={fieldError(i, "detail")}>
              {(props) => <Input {...props} value={r.detail} maxLength={ME_LIMITS.detail} onChange={(e) => set(r.key, { detail: e.target.value })} />}
            </Field>
            <DateFields
              start={r.start}
              end={r.end}
              onStart={(v) => set(r.key, { start: v })}
              onEnd={(v) => set(r.key, { end: v })}
              startError={fieldError(i, "start")}
              endError={fieldError(i, "end")}
            />
          </div>
          {only === undefined ? (
          <div>
            <Button type="button" variant="ghost" aria-label={`Remove education ${i + 1}`} onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))}>
              Remove
            </Button>
          </div>
          ) : null}
        </fieldset>
      ))}
      {only === undefined ? (
        <div>
          <Button type="button" variant="outline" onClick={() => setRows((all) => [...all, blank()])} disabled={rows.length >= ME_LIMITS.education}>
            Add education
          </Button>
        </div>
      ) : null}
      <EditBar pending={form.pending} message={form.message} onCancel={() => onClose(false)} />
    </form>
  );
}

function EducationItems({ me, open, focusTitle }: { me: MeDoc; open: (id: string) => void; focusTitle: () => void }) {
  const saveMe = useSaveMe();
  const [busy, setBusy] = React.useState(false);
  return (
    <EducationView
      education={me.education}
      busy={busy}
      onEdit={open}
      onRemove={async (entry) => {
        // The item and its button go away: focus moves to the card heading, not the page.
        focusTitle();
        setBusy(true);
        await saveMe("education", { education: me.education.filter((e) => e.id !== entry.id) }, "Education removed");
        setBusy(false);
      }}
    />
  );
}

export function EducationCard({ me }: { me: MeDoc }) {
  const fill = useFill();
  if (fill.decisionOf("education") !== null) {
    return (
      <ProposalCard
        section="education"
        me={me}
        renderView={(proposed) => <EducationView education={proposed.education} />}
        renderEditor={(proposed, close) => <EducationEditor me={proposed} adding={false} onClose={close} />}
      />
    );
  }
  return (
    <SectionCard
      title="Education"
      isEmpty={isMeEmpty(me, "education")}
      emptyText="Optional. Degrees, courses or certificates."
      addLabel="Add education"
      headerAddLabel="Add education"
      noSectionEdit
      view={(open, focusTitle) => <EducationItems me={me} open={open} focusTitle={focusTitle} />}
      editor={({ close, adding, target }) => <EducationEditor me={me} only={adding ? "new" : target} adding={adding} onClose={close} />}
    />
  );
}
