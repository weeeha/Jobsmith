"use client";

import * as React from "react";

import { newKey, EditBar, Field, SectionCard, useSaveMe, useSectionForm } from "@/components/me/section-card";
import { ProposalCard, useFill } from "@/components/me/fill-review";
import { Button } from "@/components/ui/button";
import { ROW_CLASS } from "@/components/card-actions";
import { RowActions } from "@/components/row-actions";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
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

const monthKey = (value: string) => Number(value.slice(0, 4)) * 100 + (value.length > 4 ? Number(value.slice(5, 7)) : 1);

/** A copy for display: newest start first, a current item (no end) before a finished one, then stored order. */
export function newestFirst<T extends { start: string; end: string | null }>(items: T[]): T[] {
  return [...items].sort((a, b) => monthKey(b.start) - monthKey(a.start) || Number(a.end !== null) - Number(b.end !== null));
}

export function ExperienceView({ roles, onEdit, onRemove, busy }: { roles: MeRole[]; onEdit?: (id: string) => void; onRemove?: (role: MeRole) => void; busy?: boolean }) {
  return (
    <ol className="flex flex-col">
      {newestFirst(roles).map((r) => (
        <li key={r.id} className={cn(ROW_CLASS, "flex flex-col gap-1 border-t py-3 first:border-t-0 first:pt-0 last:pb-0")}>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
            <h3 className="min-w-0 flex-1 basis-64 text-sm font-medium wrap-anywhere">{r.role}</h3>
            <time className="text-xs whitespace-nowrap text-muted-foreground">{formatRange(r.start, r.end)}</time>
          </div>
          <p className="text-muted-foreground wrap-anywhere">{r.company}</p>
          {r.points.length > 0 ? (
            <ul className="mt-1 flex max-w-prose list-disc flex-col gap-0.5 ps-4.5 marker:text-text-tertiary">
              {r.points.map((p, i) => (
                <li key={i} className="wrap-anywhere">{p}</li>
              ))}
            </ul>
          ) : null}
          <MeItemActions
            subject={`${r.role} at ${r.company}`}
            onEdit={onEdit ? () => onEdit(r.id) : undefined}
            onRemove={onRemove ? () => onRemove(r) : undefined}
            busy={busy}
          />
        </li>
      ))}
    </ol>
  );
}

/**
 * Edit and Remove for one item of a Me list (a role, a course): shown on row
 * hover or focus, and in a More menu on touch. `subject` names the item
 * ("Design Lead at Northwind").
 */
export function MeItemActions({ subject, onEdit, onRemove, busy }: { subject: string; onEdit?: () => void; onRemove?: () => void; busy?: boolean }) {
  if (!onEdit && !onRemove) return null;
  return (
    <div className="flex pt-1">
      <RowActions
        label={`Actions for ${subject}`}
        disabled={busy}
        className="gap-1"
        menu={
          <>
            {onEdit ? <DropdownMenuItem onClick={onEdit}>Edit</DropdownMenuItem> : null}
            {onRemove ? <DropdownMenuItem onClick={onRemove}>Remove</DropdownMenuItem> : null}
          </>
        }
      >
        {onEdit ? (
          <Button variant="ghost" size="sm" disabled={busy} aria-label={`Edit ${subject}`} onClick={onEdit}>
            Edit
          </Button>
        ) : null}
        {onRemove ? (
          <Button variant="ghost" size="sm" disabled={busy} aria-label={`Remove ${subject}`} onClick={onRemove}>
            Remove
          </Button>
        ) : null}
      </RowActions>
    </div>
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

/**
 * Edits roles. With `only` set it shows one role by id, or "new" for one empty role appended;
 * the rest of the list is sent unchanged, in stored order. Without it, every role.
 */
export function ExperienceEditor({ me, only, adding, onClose }: { me: MeDoc; only?: string; adding: boolean; onClose: (saved: boolean) => void }) {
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
    return adding || only === "new" || existing.length === 0 ? [...existing, blank()] : existing;
  });
  const form = useSectionForm("experience", onClose);
  const shown = rows.map((r, i) => ({ r, i })).filter(({ r }) => only === undefined || (only === "new" ? r.id === undefined : r.id === only));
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
      {shown.map(({ r, i }) => (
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
          {only === undefined ? (
          <div>
            <Button type="button" variant="ghost" aria-label={`Remove role ${i + 1}`} onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))}>
              Remove
            </Button>
          </div>
          ) : null}
        </fieldset>
      ))}
      {only === undefined ? (
        <div>
          <Button type="button" variant="outline" onClick={() => setRows((all) => [...all, blank()])} disabled={rows.length >= ME_LIMITS.roles}>
            Add role
          </Button>
        </div>
      ) : null}
      <EditBar pending={form.pending} message={form.message} onCancel={() => onClose(false)} />
    </form>
  );
}

/** The role list with its own Edit and Remove; Remove saves the list without that role. */
function ExperienceItems({ me, open, focusTitle }: { me: MeDoc; open: (id: string) => void; focusTitle: () => void }) {
  const saveMe = useSaveMe();
  const [busy, setBusy] = React.useState(false);
  return (
    <ExperienceView
      roles={me.experience}
      busy={busy}
      onEdit={open}
      onRemove={async (role) => {
        // The item and its button go away: focus moves to the card heading, not the page.
        focusTitle();
        setBusy(true);
        await saveMe("experience", { experience: me.experience.filter((r) => r.id !== role.id) }, "Role removed");
        setBusy(false);
      }}
    />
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
      noSectionEdit
      view={(open, focusTitle) => <ExperienceItems me={me} open={open} focusTitle={focusTitle} />}
      editor={({ close, adding, target }) => <ExperienceEditor me={me} only={adding ? "new" : target} adding={adding} onClose={close} />}
    />
  );
}
