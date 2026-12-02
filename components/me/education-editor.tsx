"use client";

import * as React from "react";

import { DateFields, formatRange } from "@/components/me/experience-editor";
import { ProposalCard, useFill } from "@/components/me/fill-review";
import { newKey, EditBar, Field, SectionCard, useSectionForm } from "@/components/me/section-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isMeEmpty, ME_LIMITS, type MeDoc, type MeEducation } from "@/lib/me/doc";

export function EducationView({ education }: { education: MeEducation[] }) {
  return (
    <ol className="flex flex-col">
      {education.map((e) => (
        <li key={e.id} className="flex flex-col gap-1 border-t py-3 first:border-t-0 first:pt-0 last:pb-0">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
            <h3 className="min-w-0 flex-1 basis-64 text-sm font-medium">{e.detail || e.school}</h3>
            <time className="text-xs whitespace-nowrap text-muted-foreground">{formatRange(e.start, e.end)}</time>
          </div>
          {e.detail ? <p className="text-muted-foreground">{e.school}</p> : null}
        </li>
      ))}
    </ol>
  );
}

type Row = { key: string; id?: string; school: string; detail: string; start: string; end: string };

export function EducationEditor({ me, adding, onClose }: { me: MeDoc; adding: boolean; onClose: (saved: boolean) => void }) {
  const blank = (): Row => ({ key: newKey(), school: "", detail: "", start: "", end: "" });
  const [rows, setRows] = React.useState<Row[]>(() => {
    const existing = me.education.map((e) => ({ key: newKey(), id: e.id, school: e.school, detail: e.detail, start: e.start, end: e.end ?? "" }));
    return adding || existing.length === 0 ? [...existing, blank()] : existing;
  });
  const form = useSectionForm("education", onClose);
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
      {rows.map((r, i) => (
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
          <div>
            <Button type="button" variant="ghost" aria-label={`Remove education ${i + 1}`} onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))}>
              Remove
            </Button>
          </div>
        </fieldset>
      ))}
      <div>
        <Button type="button" variant="outline" onClick={() => setRows((all) => [...all, blank()])} disabled={rows.length >= ME_LIMITS.education}>
          Add education
        </Button>
      </div>
      <EditBar pending={form.pending} message={form.message} onCancel={() => onClose(false)} />
    </form>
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
      view={<EducationView education={me.education} />}
      editor={({ close, adding }) => <EducationEditor me={me} adding={adding} onClose={close} />}
    />
  );
}
