"use client";

import * as React from "react";
import Link from "next/link";
import { X } from "lucide-react";

import { FillButton, ProposalCard, useFill } from "@/components/me/fill-review";
import { AddIcon, newKey, EditBar, EmptyLine, Field, LinkCard, SectionCard, useSaveMe, useSectionForm } from "@/components/me/section-card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { isMeEmpty, ME_LIMITS, type MeDoc, type MeSkillGroup } from "@/lib/me/doc";
import { cn } from "@/lib/utils";

type Postings = { rows: { skill: string; count: number }[]; none: string[]; jobs: number };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function Chips({ skills, group, onRemove, disabled }: { skills: string[]; group?: string; onRemove?: (skill: string) => void; disabled?: boolean }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {skills.map((s) => (
        <li key={s} className={cn("inline-flex min-h-7 max-w-full items-center rounded-md bg-muted text-sm wrap-anywhere", onRemove ? "ps-2.5 pe-0.5" : "px-2.5")}>
          {s}
          {onRemove ? (
            <button
              type="button"
              disabled={disabled}
              aria-label={`Remove ${s} from ${group}`}
              onClick={() => onRemove(s)}
              className="ms-0.5 grid size-6 place-items-center rounded-sm text-muted-foreground outline-none hover:bg-surface-tertiary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              <X className="size-3" aria-hidden="true" />
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/**
 * Named groups of skills. Wide, each group is a row (name, chips, actions); in a narrow card
 * the chips and the add form drop under the name, by container width, not screen width.
 */
export function GroupList({ groups, chips, actions, footer }: { groups: MeSkillGroup[]; chips?: (g: MeSkillGroup) => React.ReactNode; actions?: (g: MeSkillGroup) => React.ReactNode; footer?: (g: MeSkillGroup) => React.ReactNode }) {
  return (
    <ol className="@container flex flex-col">
      {groups.map((g) => (
        <li key={g.id} className="flex flex-wrap items-start gap-x-4 gap-y-3 border-t py-4 first:border-t-0 first:pt-1 last:pb-0">
          <h3 className="order-1 min-w-0 flex-1 text-sm font-medium wrap-anywhere @xl:w-48 @xl:flex-none">
            {g.name}
            <span className="block text-xs font-normal text-muted-foreground">{plural(g.skills.length, "skill", "skills")}</span>
          </h3>
          <div className="order-3 basis-full @xl:order-2 @xl:min-w-0 @xl:flex-1 @xl:basis-0">
            {chips ? chips(g) : <Chips skills={g.skills} />}
          </div>
          {actions ? <div className="order-2 @xl:order-3">{actions(g)}</div> : null}
          {footer ? <div className="order-4 basis-full">{footer(g)}</div> : null}
        </li>
      ))}
    </ol>
  );
}

type Row = { key: string; id?: string; name: string; skills: string };
const splitSkills = (text: string) => text.split(/[,\n]/).map((s) => s.trim()).filter(Boolean);

/**
 * Edits groups of skills. With `only` it shows that one group (the rest are kept as they are);
 * without it, every group. `adding` appends a blank group.
 */
export function SkillsEditor({ me, only, adding, onClose }: { me: MeDoc; only?: string; adding: boolean; onClose: (saved: boolean) => void }) {
  const blank = (): Row => ({ key: newKey(), name: "", skills: "" });
  const [rows, setRows] = React.useState<Row[]>(() => {
    const existing = me.skills.map((g) => ({ key: newKey(), id: g.id, name: g.name, skills: g.skills.join(", ") }));
    return adding || existing.length === 0 ? [...existing, blank()] : existing;
  });
  const form = useSectionForm("skills", onClose);
  const set = (key: string, patch: Partial<Row>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const shown = rows.map((r, i) => ({ r, i })).filter(({ r }) => only === undefined || r.id === only || r.id === undefined);
  const fieldError = (i: number, name: string) =>
    Object.entries(form.fields).find(([path]) => path === `skills.${i}.${name}` || path.startsWith(`skills.${i}.${name}.`))?.[1];

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void form.submit({
          skills: rows.map((r) => ({ ...(r.id ? { id: r.id } : {}), name: r.name.trim(), skills: splitSkills(r.skills) })),
        });
      }}
    >
      {form.fields.skills ? <p className="text-sm text-destructive">{form.fields.skills}</p> : null}
      {shown.map(({ r, i }) => (
        <fieldset key={r.key} className="flex flex-col gap-3 border-t pt-4 first:border-t-0 first:pt-0">
          <legend className="text-sm font-medium">Group {i + 1}</legend>
          <Field label="Group name" error={fieldError(i, "name")} className="max-w-sm">
            {(props) => <Input {...props} value={r.name} maxLength={ME_LIMITS.groupName} onChange={(e) => set(r.key, { name: e.target.value })} />}
          </Field>
          <Field label="Skills" error={fieldError(i, "skills")} hint={`Separate skills with commas, up to ${ME_LIMITS.skills}.`} className="max-w-prose">
            {(props) => <Textarea {...props} rows={3} value={r.skills} onChange={(e) => set(r.key, { skills: e.target.value })} />}
          </Field>
          <div>
            <Button type="button" variant="ghost" aria-label={`Remove group ${i + 1}`} onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))}>
              Remove group
            </Button>
          </div>
        </fieldset>
      ))}
      {only === undefined ? (
        <div>
          <Button type="button" variant="outline" disabled={rows.length >= ME_LIMITS.skillGroups} onClick={() => setRows((all) => [...all, blank()])}>
            Add group
          </Button>
        </div>
      ) : null}
      <EditBar pending={form.pending} message={form.message} onCancel={() => onClose(false)} />
    </form>
  );
}

/**
 * One input under a group: adds the skills typed (split on commas and new lines, as the group
 * editor splits them) and saves the whole section. `busy` is shared with chip removal, so only
 * one save of the section runs at a time.
 */
function AddSkill({ me, group, busy, onBusy }: { me: MeDoc; group: MeSkillGroup; busy: boolean; onBusy: (busy: boolean) => void }) {
  const [value, setValue] = React.useState("");
  const [already, setAlready] = React.useState<string | null>(null);
  const form = useSectionForm("skills", (saved) => {
    if (saved) setValue("");
  });
  const index = me.skills.findIndex((g) => g.id === group.id);
  const error = already ?? Object.entries(form.fields).find(([path]) => path.startsWith(`skills.${index}.`))?.[1] ?? form.message ?? undefined;
  return (
    <form
      className="flex flex-col gap-1.5"
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        const seen = new Set(group.skills.map((s) => s.toLowerCase()));
        const added = splitSkills(value).filter((s) => {
          const key = s.toLowerCase();
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
        setAlready(null);
        if (added.length === 0) {
          if (value.trim() !== "") setAlready(`Already in ${group.name}.`);
          return;
        }
        onBusy(true);
        await form.submit({ skills: me.skills.map((g) => (g.id === group.id ? { ...g, skills: [...g.skills, ...added] } : g)) });
        onBusy(false);
      }}
    >
      <div className="flex gap-1.5">
        <Input
          id={addSkillId(group.id)}
          aria-label={`Add a skill to ${group.name}`}
          placeholder="Add a skill"
          readOnly={busy}
          aria-busy={form.pending || undefined}
          className="h-8 max-w-44 max-md:h-10 max-md:max-w-none max-md:flex-1"
          value={value}
          maxLength={ME_LIMITS.skill}
          aria-invalid={error ? true : undefined}
          onChange={(e) => {
            setAlready(null);
            setValue(e.target.value);
          }}
        />
        <Button type="submit" variant="outline" className="max-md:h-10" aria-label={`Add skill to ${group.name}`} disabled={busy}>
          Add
        </Button>
      </div>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </form>
  );
}

const addSkillId = (groupId: string) => `me-add-skill-${groupId}`;

/** The Skills tab: every group with its chips, an Edit for each and one input to add a skill. */
export function SkillsTab({ me }: { me: MeDoc }) {
  const [editing, setEditing] = React.useState<null | { only?: string; adding: boolean }>(null);
  const close = React.useCallback(() => setEditing(null), []);
  const empty = isMeEmpty(me, "skills");
  const saveMe = useSaveMe();
  // One save of the section at a time: an add and a chip removal each write the whole list.
  const [busy, setBusy] = React.useState(false);
  const removeSkill = async (group: MeSkillGroup, skill: string) => {
    if (busy) return;
    // The chip goes away: focus moves to the group's own add input instead of the page.
    document.getElementById(addSkillId(group.id))?.focus();
    setBusy(true);
    await saveMe("skills", { skills: me.skills.map((g) => (g.id === group.id ? { ...g, skills: g.skills.filter((s) => s !== skill) } : g)) }, `${skill} removed`);
    setBusy(false);
  };

  return (
    <Card role="region" aria-labelledby="me-groups-heading" data-slot="me-skills">
      <CardHeader className="items-center">
        <CardTitle>
          <h2 id="me-groups-heading" className="text-sm font-semibold">
            Skills in groups
          </h2>
        </CardTitle>
        {!empty && editing === null ? (
          <CardAction className="self-center">
            <Button variant="outline" onClick={() => setEditing({ adding: true })}>
              <AddIcon />
              Add group
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {editing !== null && (editing.only === undefined) ? (
          <SkillsEditor me={me} adding={editing.adding} onClose={close} />
        ) : empty ? (
          <EmptyLine text="No skills yet. Add them in groups, such as Craft, Research and Tools, or fill them from your resume.">
            <FillButton />
            <Button variant="outline" onClick={() => setEditing({ adding: true })}>
              <AddIcon />
              Add group
            </Button>
          </EmptyLine>
        ) : (
          <>
            <p className="max-w-prose text-muted-foreground">
              Name the skills you would put on a resume. Strengths and gaps counts how often saved postings ask for each one.
            </p>
            <GroupList
              groups={me.skills}
              chips={(g) => <Chips skills={g.skills} group={g.name} disabled={busy || editing !== null} onRemove={(s) => void removeSkill(g, s)} />}
              actions={(g) =>
                editing?.only === g.id ? null : (
                  <Button variant="ghost" aria-label={`Edit ${g.name}`} className="max-md:h-10" onClick={() => setEditing({ only: g.id, adding: false })}>
                    Edit
                  </Button>
                )
              }
              footer={(g) =>
                // While a group editor is open it saves every group, so nothing else may change them.
                editing?.only === g.id ? (
                  <SkillsEditor me={me} only={g.id} adding={false} onClose={close} />
                ) : editing === null ? (
                  <AddSkill me={me} group={g} busy={busy} onBusy={setBusy} />
                ) : null
              }
            />
          </>
        )}
      </CardContent>
    </Card>
  );
}

/** Skills on the Profile tab: a link to the Skills tab, its top skills by how many postings ask for them. */
export function SkillsSummaryCard({ me, postings }: { me: MeDoc; postings: Postings }) {
  const fill = useFill();
  if (fill.decisionOf("skills") !== null) {
    return (
      <ProposalCard
        section="skills"
        me={me}
        renderView={(proposed) => <GroupList groups={proposed.skills} />}
        renderEditor={(proposed, close) => <SkillsEditor me={proposed} adding={false} onClose={close} />}
      />
    );
  }
  if (isMeEmpty(me, "skills")) {
    return (
      <SectionCard
        title="Skills"
        isEmpty
        emptyText="Named skills in groups. Strengths and gaps counts how often saved postings ask for them."
        emptyAction={
          <Link href="/me?tab=skills" className={buttonVariants({ variant: "outline" })}>
            <AddIcon />
            Add skills
          </Link>
        }
        addLabel="Add skills"
        view={null}
        editor={() => null}
      />
    );
  }
  const all = me.skills.flatMap((g) => g.skills);
  const ranked = [...postings.rows.map((r) => r.skill), ...postings.none.filter((s) => !postings.rows.some((r) => r.skill === s))];
  const top = (ranked.length > 0 ? ranked : all).slice(0, 8);
  return (
    <LinkCard title="Skills" href="/me?tab=skills" note={`${all.length} in ${plural(me.skills.length, "group", "groups")}`}>
      <Chips skills={top} />
      {postings.rows.length > 0 ? <p className="text-xs text-muted-foreground">Shown by how many saved postings ask for them.</p> : null}
    </LinkCard>
  );
}
