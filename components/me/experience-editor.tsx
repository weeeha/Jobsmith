"use client";

import * as React from "react";

import { newKey, EditBar, Field, SectionCard, useSectionForm } from "@/components/me/section-card";
import { ProposalCard, useFill } from "@/components/me/fill-review";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { isMeEmpty, ME_LIMITS, type MeDoc, type MeRole } from "@/lib/me/doc";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatDate(value: string): string {
  const [year, month] = value.split("-");
  return month ? `${MONTHS[Number(month) - 1] ?? month} ${year}` : year;
}

/** "Mar 2022 to now", "Jun 2018 to Feb 2022", "2012 to 2016". */
export function formatRange(start: string, end: string | null): string {
  return `${formatDate(start)} to ${end === null ? "now" : formatDate(end)}`;
}

export function ExperienceView({ roles }: { roles: MeRole[] }) {
  return (
    <ol className="flex flex-col">
      {roles.map((r) => (
        <li key={r.id} className="flex flex-col gap-1 border-t py-3 first:border-t-0 first:pt-0 last:pb-0">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
            <h3 className="min-w-0 flex-1 basis-64 text-sm font-medium">{r.role}</h3>
            <time className="text-xs whitespace-nowrap text-muted-foreground">{formatRange(r.start, r.end)}</time>
          </div>
          <p className="text-muted-foreground">{r.company}</p>
          {r.points.length > 0 ? (
            <ul className="mt-1 flex max-w-prose list-disc flex-col gap-0.5 ps-4.5 marker:text-text-tertiary">
              {r.points.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

/** Start and end of a role or a course: text, because "2021" and "2021-06" are both valid. */
export function DateFields({
  start,
  end,
  onStart,
  onEnd,
  startError,
  endError,
}: {
  start: string;
  end: string;
  onStart: (v: string) => void;
  onEnd: (v: string) => void;
  startError?: string;
  endError?: string;
}) {
  return (
    <>
      <Field label="Start" error={startError} hint="A year or a year and month, like 2021-06.">
        {(props) => <Input {...props} value={start} onChange={(e) => onStart(e.target.value)} placeholder="2021-06" />}
      </Field>
      <Field label="End" error={endError} hint="Leave blank if it is not over.">
        {(props) => <Input {...props} value={end} onChange={(e) => onEnd(e.target.value)} placeholder="2023" />}
      </Field>
    </>
  );
}

type Row = { key: string; id?: string; role: string; company: string; start: string; end: string; points: string };

export function ExperienceEditor({ me, adding, onClose }: { me: MeDoc; adding: boolean; onClose: (saved: boolean) => void }) {
  const blank = (): Row => ({ key: newKey(), role: "", company: "", start: "", end: "", points: "" });
  const [rows, setRows] = React.useState<Row[]>(() => {
    const existing = me.experience.map((r) => ({
      key: newKey(),
      id: r.id,
      role: r.role,
      company: r.company,
      start: r.start,
      end: r.end ?? "",
      points: r.points.join("\n"),
    }));
    return adding || existing.length === 0 ? [...existing, blank()] : existing;
  });
  const form = useSectionForm("experience", onClose);
  const set = (key: string, patch: Partial<Row>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const fieldError = (i: number, name: string) =>
    Object.entries(form.fields).find(([path]) => path === `experience.${i}.${name}` || path.startsWith(`experience.${i}.${name}.`))?.[1];

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void form.submit({
          experience: rows.map((r) => ({
            ...(r.id ? { id: r.id } : {}),
            role: r.role.trim(),
            company: r.company.trim(),
            start: r.start.trim(),
            end: r.end.trim() === "" ? null : r.end.trim(),
            points: r.points.split("\n").map((p) => p.trim()).filter(Boolean),
          })),
        });
      }}
    >
      {form.fields.experience ? <p className="text-sm text-destructive">{form.fields.experience}</p> : null}
      {rows.map((r, i) => (
        <fieldset key={r.key} className="flex flex-col gap-3 border-t pt-4 first:border-t-0 first:pt-0">
          <legend className="text-sm font-medium">Role {i + 1}</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Role" error={fieldError(i, "role")}>
              {(props) => <Input {...props} value={r.role} maxLength={ME_LIMITS.roleText} onChange={(e) => set(r.key, { role: e.target.value })} />}
            </Field>
            <Field label="Company" error={fieldError(i, "company")}>
              {(props) => <Input {...props} value={r.company} maxLength={ME_LIMITS.roleText} onChange={(e) => set(r.key, { company: e.target.value })} />}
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
          <Field label="What you did" error={fieldError(i, "points")} hint={`One point per line, up to ${ME_LIMITS.points}.`} className="max-w-prose">
            {(props) => <Textarea {...props} rows={4} value={r.points} onChange={(e) => set(r.key, { points: e.target.value })} />}
          </Field>
          <div>
            <Button type="button" variant="ghost" aria-label={`Remove role ${i + 1}`} onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))}>
              Remove
            </Button>
          </div>
        </fieldset>
      ))}
      <div>
        <Button type="button" variant="outline" onClick={() => setRows((all) => [...all, blank()])} disabled={rows.length >= ME_LIMITS.roles}>
          Add role
        </Button>
      </div>
      <EditBar pending={form.pending} message={form.message} onCancel={() => onClose(false)} />
    </form>
  );
}

export function ExperienceCard({ me }: { me: MeDoc }) {
  const fill = useFill();
  if (fill.decisionOf("experience") !== null) {
    return (
      <ProposalCard
        section="experience"
        me={me}
        renderView={(proposed) => <ExperienceView roles={proposed.experience} />}
        renderEditor={(proposed, close) => <ExperienceEditor me={proposed} adding={false} onClose={close} />}
      />
    );
  }
  return (
    <SectionCard
      title="Experience"
      isEmpty={isMeEmpty(me, "experience")}
      emptyText="Each role with its company, dates and a few lines on what you did."
      addLabel="Add role"
      headerAddLabel="Add role"
      view={<ExperienceView roles={me.experience} />}
      editor={({ close, adding }) => <ExperienceEditor me={me} adding={adding} onClose={close} />}
    />
  );
}
