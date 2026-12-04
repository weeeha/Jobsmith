"use client";

import * as React from "react";

import { newKey, EditBar, Field, useSectionForm } from "@/components/me/section-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ME_LIMITS, type MeDoc } from "@/lib/me/doc";

type Row = { key: string; id?: string; label: string; url: string };

/** Name, headline, location and links. The headline is the one the onboarding and Settings pages also show. */
export function HeaderEditor({ me, placeholder, headline, onClose }: { me: MeDoc; placeholder: string; headline: string; onClose: (saved: boolean) => void }) {
  const [values, setValues] = React.useState({ name: me.name, headline, location: me.location });
  const [rows, setRows] = React.useState<Row[]>(() => me.links.map((l) => ({ key: newKey(), id: l.id, label: l.label, url: l.url })));
  const form = useSectionForm("header", onClose);
  const set = (key: string, patch: Partial<Row>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  return (
    <Card data-slot="me-header-editor">
      <CardContent>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void form.submit({
              name: values.name,
              headline: values.headline,
              location: values.location,
              links: rows.map((r) => ({ ...(r.id ? { id: r.id } : {}), label: r.label.trim(), url: r.url.trim() })),
            });
          }}
        >
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Name" error={form.fields.name}>
              {(props) => <Input {...props} placeholder={placeholder} value={values.name} maxLength={ME_LIMITS.name} onChange={(e) => setValues((v) => ({ ...v, name: e.target.value }))} />}
            </Field>
            <Field label="Location" error={form.fields.location}>
              {(props) => <Input {...props} value={values.location} maxLength={ME_LIMITS.location} onChange={(e) => setValues((v) => ({ ...v, location: e.target.value }))} />}
            </Field>
            <Field label="Headline" error={form.fields.headline} className="md:col-span-2">
              {(props) => <Input {...props} value={values.headline} maxLength={ME_LIMITS.headline} onChange={(e) => setValues((v) => ({ ...v, headline: e.target.value }))} />}
            </Field>
          </div>
          {form.fields.links ? <p className="text-sm text-destructive">{form.fields.links}</p> : null}
          {rows.map((r, i) => (
            <fieldset key={r.key} className="flex flex-col gap-3">
              <legend className="sr-only">Link {i + 1}</legend>
              <div className="grid gap-3 md:grid-cols-3">
                <Field label={`Link ${i + 1} label`} error={form.fields[`links.${i}.label`]}>
                  {(props) => <Input {...props} value={r.label} maxLength={ME_LIMITS.linkLabel} onChange={(e) => set(r.key, { label: e.target.value })} />}
                </Field>
                <Field label={`Link ${i + 1} address`} error={form.fields[`links.${i}.url`]} className="md:col-span-2">
                  {(props) => <Input {...props} type="url" inputMode="url" value={r.url} maxLength={ME_LIMITS.linkUrl} onChange={(e) => set(r.key, { url: e.target.value })} />}
                </Field>
              </div>
              <div>
                <Button type="button" variant="ghost" aria-label={`Remove link ${i + 1}`} onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))}>
                  Remove link
                </Button>
              </div>
            </fieldset>
          ))}
          <div>
            <Button
              type="button"
              variant="outline"
              disabled={rows.length >= ME_LIMITS.links}
              onClick={() => setRows((all) => [...all, { key: newKey(), label: "", url: "" }])}
            >
              Add link
            </Button>
          </div>
          <EditBar pending={form.pending} message={form.message} onCancel={() => onClose(false)} />
        </form>
      </CardContent>
    </Card>
  );
}
