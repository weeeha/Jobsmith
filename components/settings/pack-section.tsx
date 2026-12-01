"use client";

import * as React from "react";
import { toast } from "sonner";

import { choosePackAction } from "@/app/(app)/settings/actions";
import { useAnnounce } from "@/components/live-announcer";
import { PackSwitchDialog, type PackOption } from "@/components/settings/pack-switch-dialog";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { correctFocusOnceLost } from "@/lib/dom/focus";
import type { PackNotice } from "@/lib/packs/active";
import { messageFor } from "@/lib/pipeline/messages";

export interface PackSectionProps {
  packs: PackOption[];
  activeId: string;
  notices: PackNotice[];
}

export function PackSection({ packs, activeId, notices }: PackSectionProps): React.ReactElement {
  const [target, setTarget] = React.useState<PackOption | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();
  const announce = useAnnounce();
  const baseId = React.useId();
  const rootRef = React.useRef<HTMLDivElement>(null);
  const active = packs.find((pack) => pack.id === activeId);

  const checkedRadio = React.useCallback(
    () => rootRef.current?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]') ?? null,
    [],
  );

  function pick(id: string) {
    if (id === activeId) return;
    const next = packs.find((pack) => pack.id === id);
    if (!next) return;
    setError(null);
    setTarget(next);
  }

  function run(packId: string, after: (name: string) => void, name: string) {
    startTransition(async () => {
      try {
        const result = await choosePackAction(packId);
        if (!result.ok) {
          setError(messageFor(result.code === "unknown_pack" ? "invalid" : result.code));
          return;
        }
        setError(null);
        after(name);
      } catch (cause) {
        console.error("choose pack failed", cause);
        setError(messageFor("unexpected"));
      }
    });
  }

  function confirmSwitch() {
    if (!target) return;
    const chosen = target;
    run(
      chosen.id,
      (name) => {
        setTarget(null);
        announce(`Role pack changed to ${name}.`);
        toast.success(`Role pack changed to ${name}.`);
        correctFocusOnceLost(() => checkedRadio()?.focus());
      },
      chosen.name,
    );
  }

  return (
    <div ref={rootRef} className="flex flex-col gap-3 border-t border-border pt-6">
      <div className="flex flex-col gap-1">
        <h3 id={`${baseId}-label`} className="text-sm font-medium">
          Role pack
        </h3>
        <p className="text-xs text-muted-foreground">
          Names the board columns and the seniority levels, and adds guidance to extraction and fit scoring.
        </p>
      </div>

      {notices.map((notice) => (
        <div key={`${notice.kind}-${notice.packId}`} role="status" className="flex flex-col gap-2 rounded-lg bg-surface-fill p-3 text-sm">
          <p>{notice.message}</p>
          {notice.kind === "updated" && active ? (
            <ol aria-label={`${active.name} stages`} className="list-decimal pl-5 text-muted-foreground">
              {active.stages.map((stage, index) => (
                <li key={`${index}-${stage.label}`}>{stage.label}</li>
              ))}
            </ol>
          ) : null}
          {notice.kind === "updated" ? (
            <div>
              <Button size="sm" variant="outline" disabled={pending} onClick={() => run(notice.packId, () => undefined, notice.packId)}>
                Dismiss
              </Button>
            </div>
          ) : null}
        </div>
      ))}

      <RadioGroup aria-labelledby={`${baseId}-label`} value={activeId} onValueChange={(value) => pick(String(value))}>
        {packs.map((pack) => {
          const id = `${baseId}-${pack.id}`;
          return (
            <div key={pack.id} className="flex items-start gap-3">
              {/* Base UI renders the radio as a span with its own id, so the
                  label's htmlFor does not reach it; aria-labelledby names it. */}
              <RadioGroupItem
                id={id}
                value={pack.id}
                aria-labelledby={`${id}-label`}
                aria-describedby={`${id}-desc`}
                className="mt-0.5"
              />
              <div className="flex flex-col gap-0.5">
                <label id={`${id}-label`} htmlFor={id} className="text-sm font-medium">
                  {pack.name}
                </label>
                <p id={`${id}-desc`} className="text-xs text-muted-foreground">
                  {pack.description}
                </p>
              </div>
            </div>
          );
        })}
      </RadioGroup>

      <PackSwitchDialog
        target={target}
        pending={pending}
        error={error}
        onCancel={() => {
          setTarget(null);
          setError(null);
        }}
        onSwitch={confirmSwitch}
        finalFocus={checkedRadio}
      />
    </div>
  );
}
