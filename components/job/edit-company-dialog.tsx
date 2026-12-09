"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

import { updateCompanyAction } from "@/app/(app)/jobs/[slug]/actions";
import { updateCompanyFromListAction } from "@/app/(app)/companies/actions";
import { CompanyLogo } from "@/components/companies/company-logo";
import { FieldRow } from "@/components/super-ai/field-row";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { submitViaTransition } from "@/lib/forms/submit";
import type { FormState } from "@/lib/forms/state";
import type { CompanyFacts } from "@/lib/companies/overview";
import { logoUrl } from "@/lib/companies/logo-url";
import { demoLogoFor } from "@/lib/demo/logos";

const SUMMARY_MAX = 160;

export function EditCompanyDialogTrigger({ company, opportunityId }: { company: CompanyFacts; opportunityId?: string }) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        Edit company
      </Button>
      <EditCompanyDialog company={company} opportunityId={opportunityId} open={open} onOpenChange={setOpen} />
    </>
  );
}

/**
 * Edit company, opened from a job (revalidates that job) or from the
 * Companies page (no job). The logo saves as soon as a file is picked; the
 * other fields save with Save.
 */
export function EditCompanyDialog({
  company,
  opportunityId,
  open,
  onOpenChange,
}: {
  company: CompanyFacts;
  opportunityId?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {/* Separate component inside DialogContent, same reasoning as
            edit-details-dialog.tsx's EditDetailsForm: the Popup unmounts
            its children while closed, so every reopen starts a fresh
            useActionState instead of a previous attempt's stale error. */}
        <EditCompanyForm onOpenChange={onOpenChange} company={company} opportunityId={opportunityId} />
      </DialogContent>
    </Dialog>
  );
}

function EditCompanyForm({
  onOpenChange,
  company,
  opportunityId,
}: {
  onOpenChange: (open: boolean) => void;
  company: CompanyFacts;
  opportunityId?: string;
}) {
  const action = opportunityId
    ? updateCompanyAction.bind(null, company.id, opportunityId)
    : updateCompanyFromListAction.bind(null, company.id);
  const [state, formAction, pending] = React.useActionState<FormState, FormData>(action, undefined);
  const submitRef = React.useRef<HTMLButtonElement>(null);
  // Snapshot, not a live read of `company`: same reasoning as
  // edit-details-dialog.tsx's `initialOpportunity` - Base UI keeps this form
  // mounted for its own closing-transition animation after a successful save
  // flips `onOpenChange(false)`, and that same save is what revalidates
  // `company` with the new values, so a live read would hand every
  // uncontrolled field here a changed `defaultValue` while still mounted,
  // which is what triggers Base UI's "changing the default value state of an
  // uncontrolled FieldControl after being initialized" warning.
  const [initialCompany] = React.useState(company);
  const [summary, setSummary] = React.useState(company.summary ?? "");

  React.useEffect(() => {
    if (state?.ok) {
      onOpenChange(false);
    } else if (state?.ok === false) {
      // Same Chromium disabled-focus-loss fix as every other form here: the
      // Save button is disabled while pending, which drops focus to <body>,
      // and the dialog's own focus trap only recaptures a Tab/Shift+Tab
      // escape, not this.
      submitRef.current?.focus();
    }
  }, [state, onOpenChange]);

  const fieldErrors = state?.ok === false ? state.fieldErrors : undefined;

  return (
    <form onSubmit={(event) => submitViaTransition(event, formAction)} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Edit company</DialogTitle>
        <p className="text-sm text-muted-foreground">{initialCompany.name}</p>
      </DialogHeader>

      {state?.ok === false ? (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      ) : null}

      <div className="dialog-fields-tall flex flex-col gap-4 overflow-y-auto">
        <LogoField
          companyId={initialCompany.id}
          name={initialCompany.name}
          assetId={company.logoAssetId ?? null}
          sampleSrc={demoLogoFor(initialCompany.domain)}
        />

        <FieldRow label="Short description" error={fieldErrors?.summary} hint={`Shows under the name on Companies. ${summary.length} of ${SUMMARY_MAX} characters.`}>
          {(id, describedBy) => (
            <Textarea
              id={id}
              name="summary"
              rows={2}
              maxLength={SUMMARY_MAX}
              value={summary}
              onChange={(event) => setSummary(event.target.value)}
              placeholder="What the company makes, in a line or two."
              aria-describedby={describedBy}
              aria-invalid={Boolean(fieldErrors?.summary)}
            />
          )}
        </FieldRow>

        <FieldRow label="Website" error={fieldErrors?.domain}>
          {(id, describedBy) => (
            <Input
              id={id}
              name="domain"
              defaultValue={initialCompany.domain ?? ""}
              aria-describedby={describedBy}
              aria-invalid={Boolean(fieldErrors?.domain)}
            />
          )}
        </FieldRow>

        <FieldRow label="Careers page" error={fieldErrors?.careersUrl}>
          {(id, describedBy) => (
            <Input
              id={id}
              name="careersUrl"
              defaultValue={initialCompany.careersUrl ?? ""}
              aria-describedby={describedBy}
              aria-invalid={Boolean(fieldErrors?.careersUrl)}
            />
          )}
        </FieldRow>

        <FieldRow label="Size" error={fieldErrors?.size}>
          {(id, describedBy) => (
            <Input
              id={id}
              name="size"
              defaultValue={initialCompany.size ?? ""}
              aria-describedby={describedBy}
              aria-invalid={Boolean(fieldErrors?.size)}
            />
          )}
        </FieldRow>

        <FieldRow label="Industry" error={fieldErrors?.industry}>
          {(id, describedBy) => (
            <Input
              id={id}
              name="industry"
              defaultValue={initialCompany.industry ?? ""}
              aria-describedby={describedBy}
              aria-invalid={Boolean(fieldErrors?.industry)}
            />
          )}
        </FieldRow>

        <FieldRow label="Headquarters" error={fieldErrors?.hq}>
          {(id, describedBy) => (
            <Input
              id={id}
              name="hq"
              defaultValue={initialCompany.hq ?? ""}
              aria-describedby={describedBy}
              aria-invalid={Boolean(fieldErrors?.hq)}
            />
          )}
        </FieldRow>

        <FieldRow label="Notes" error={fieldErrors?.notesMd}>
          {(id, describedBy) => (
            <Textarea
              id={id}
              name="notesMd"
              defaultValue={initialCompany.notesMd ?? ""}
              aria-describedby={describedBy}
              aria-invalid={Boolean(fieldErrors?.notesMd)}
            />
          )}
        </FieldRow>
      </div>

      <DialogFooter>
        <Button ref={submitRef} type="submit" disabled={pending}>
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}

// Upload, replace or remove the logo. It saves at once (the file goes to
// /api/companies/[id]/logo), so the dialog's Save is not needed for it. A demo
// company shows its sample logo (lib/demo/logos.ts) until one is uploaded.
function LogoField({
  companyId,
  name,
  assetId,
  sampleSrc,
}: {
  companyId: string;
  name: string;
  assetId: string | null;
  sampleSrc: string | null;
}) {
  const router = useRouter();
  const inputId = React.useId();
  const helpId = `${inputId}-help`;
  const [current, setCurrent] = React.useState(assetId);
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState<{ error: boolean; text: string } | null>(null);

  async function upload(file: File) {
    setBusy(true);
    setMessage(null);
    try {
      const form = new FormData();
      form.set("file", file);
      const res = await fetch(`/api/companies/${companyId}/logo`, { method: "POST", body: form });
      const body = (await res.json().catch(() => ({}))) as { assetId?: string; error?: string };
      if (!res.ok || !body.assetId) {
        setMessage({ error: true, text: body.error ?? "The logo was not saved. Try again." });
        return;
      }
      setCurrent(body.assetId);
      setMessage({ error: false, text: "Logo saved." });
      router.refresh();
    } catch {
      setMessage({ error: true, text: "The logo was not saved. Check your connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/companies/${companyId}/logo`, { method: "DELETE" });
      if (!res.ok) {
        setMessage({ error: true, text: "The logo was not removed. Try again." });
        return;
      }
      setCurrent(null);
      setMessage({ error: false, text: sampleSrc ? "Logo removed. The sample logo shows instead." : "Logo removed. The initials show instead." });
      router.refresh();
    } catch {
      setMessage({ error: true, text: "The logo was not removed. Check your connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <fieldset className="flex flex-col gap-1.5" aria-describedby={helpId}>
      <legend className="mb-1.5 text-sm font-medium text-foreground">Logo</legend>
      <div className="flex flex-wrap items-center gap-3">
        <CompanyLogo name={name} src={logoUrl(current) ?? sampleSrc} size="lg" />
        <div className="flex flex-wrap gap-2">
          <input
            id={inputId}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="peer sr-only"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void upload(file);
            }}
          />
          {/* The real input is visually hidden; its keyboard focus shows on this label. */}
          <Button
            render={<label htmlFor={inputId} />}
            nativeButton={false}
            variant="outline"
            size="sm"
            disabled={busy}
            className="peer-focus-visible:border-ring peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50"
          >
            {current || sampleSrc ? "Replace image" : "Upload image"}
          </Button>
          {current ? (
            <Button type="button" variant="ghost" size="sm" onClick={remove} disabled={busy}>
              Remove
            </Button>
          ) : null}
        </div>
      </div>
      <p id={helpId} className="text-xs text-muted-foreground">
        PNG, JPG or WebP, square, up to 1 MB. Saved as soon as you pick it. Without a logo the company&apos;s initials show.
      </p>
      {message ? (
        <p role={message.error ? "alert" : "status"} className={message.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
          {message.text}
        </p>
      ) : null}
    </fieldset>
  );
}
