"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, FileText } from "lucide-react";
import { toast } from "sonner";

import { proposeMeAction } from "@/app/(app)/me/actions";
import { useAnnounce } from "@/components/live-announcer";
import { SavingContext, useSaveMe, SECTION_LABELS } from "@/components/me/section-card";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { isMeEmpty, type MeDoc } from "@/lib/me/doc";
import type { MeProposalSections } from "@/lib/me/propose";
import type { MeTabId } from "@/lib/me/tabs";
import { cn } from "@/lib/utils";

/** The four sections a fill proposes; the header's name, location and links are not part of the review. */
export const FILL_SECTIONS = ["about", "experience", "skills", "education"] as const;
export type FillSection = (typeof FILL_SECTIONS)[number];
type Decision = "accepted" | "skipped";

/** What one proposed section would be saved as, or null when the resume gave nothing for it. */
function payloadFor(sections: MeProposalSections, section: FillSection): Record<string, unknown> | null {
  switch (section) {
    case "about":
      return sections.about && sections.about.trim() !== "" ? { about: sections.about } : null;
    case "experience":
      return sections.experience && sections.experience.length > 0 ? { experience: sections.experience } : null;
    case "skills":
      return sections.skills && sections.skills.some((g) => g.skills.length > 0) ? { skills: sections.skills } : null;
    case "education":
      return sections.education && sections.education.length > 0 ? { education: sections.education } : null;
  }
}

export function leftText(n: number): string {
  return n === 0 ? "No sections left to check." : n === 1 ? "1 section left to check." : `${n} sections left to check.`;
}

type FillState = {
  /** The proposal while sections are left to check, otherwise null. */
  proposal: MeProposalSections | null;
  hasResume: boolean;
  running: boolean;
  /** A save is in flight: every proposal button waits. */
  busy: boolean;
  /** Counts a save that runs outside the provider (a Change editor's) into `busy`. */
  saving: (saving: boolean) => void;
  /** A section whose Change editor is open: Accept all leaves it to that editor. */
  isChanging: (section: FillSection) => boolean;
  setChanging: (section: FillSection, open: boolean) => void;
  left: number;
  decisionOf: (section: FillSection) => Decision | "open" | null;
  start: () => Promise<void>;
  discard: () => void;
  accept: (section: FillSection) => Promise<boolean>;
  accepted: (section: FillSection) => void;
  toggleSkip: (section: FillSection) => void;
  acceptAll: () => Promise<void>;
  canAcceptAll: boolean;
};

const IDLE: FillState = {
  proposal: null,
  hasResume: false,
  running: false,
  busy: false,
  saving: () => {},
  isChanging: () => false,
  setChanging: () => {},
  left: 0,
  decisionOf: () => null,
  start: async () => {},
  discard: () => {},
  accept: async () => false,
  accepted: () => {},
  toggleSkip: () => {},
  acceptAll: async () => {},
  canAcceptAll: false,
};

const FillContext = React.createContext<FillState>(IDLE);
export const useFill = () => React.useContext(FillContext);

/**
 * Holds one fill from resume: the proposal, a decision per section and the requests. Nothing
 * is stored until a section is accepted, and the proposal lives only in this component.
 */
export function FillProvider({ me, hasResume, activeTab, children }: { me: MeDoc; hasResume: boolean; activeTab: MeTabId; children: React.ReactNode }) {
  const router = useRouter();
  const announce = useAnnounce();
  const saveMe = useSaveMe();
  const [proposal, setProposal] = React.useState<MeProposalSections | null>(null);
  const [decisions, setDecisions] = React.useState<Partial<Record<FillSection, Decision>>>({});
  const [running, setRunning] = React.useState(false);
  // A count, not a flag: a Change editor's save and Accept all may overlap.
  const [saves, setSaves] = React.useState(0);
  const busy = saves > 0;
  const saving = React.useCallback((on: boolean) => setSaves((n) => Math.max(0, n + (on ? 1 : -1))), []);
  const [changing, setChangingState] = React.useState<Partial<Record<FillSection, boolean>>>({});
  const setChanging = React.useCallback((section: FillSection, open: boolean) => setChangingState((c) => ({ ...c, [section]: open })), []);

  const present = proposal ? FILL_SECTIONS.filter((s) => payloadFor(proposal, s) !== null) : [];
  const left = present.filter((s) => !decisions[s]).length;
  // Once every section is decided the review is over: nothing to close by hand.
  const active = proposal !== null && left > 0 ? proposal : null;

  const start = React.useCallback(async () => {
    setRunning(true);
    let result: Awaited<ReturnType<typeof proposeMeAction>> | null = null;
    try {
      result = await proposeMeAction();
    } catch (error) {
      console.error("propose me failed", error);
    }
    setRunning(false);
    if (!result) {
      toast.error("Could not read your resume. Try again.");
      return;
    }
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    const found = FILL_SECTIONS.filter((s) => payloadFor(result.data.sections, s) !== null).length;
    if (found === 0) {
      toast.error("No known sections were found in the resume.");
      return;
    }
    setDecisions({});
    setChangingState({});
    setProposal(result.data.sections);
    announce(`Proposed from your resume. ${leftText(found)}`);
    // The proposals show on the Profile tab.
    if (activeTab !== "profile") router.push("/me?tab=profile");
  }, [activeTab, announce, router]);

  const accept = React.useCallback(
    async (section: FillSection) => {
      const payload = proposal ? payloadFor(proposal, section) : null;
      if (!payload) return false;
      saving(true);
      const outcome = await saveMe(section, payload);
      saving(false);
      if (outcome.ok) setDecisions((d) => ({ ...d, [section]: "accepted" }));
      return outcome.ok;
    },
    [proposal, saveMe, saving],
  );

  const acceptAll = React.useCallback(async () => {
    if (!proposal) return;
    // Only sections that are empty now: a filled one is the person's to replace, one by one.
    // A section whose Change editor is open is that editor's to save.
    const eligible = present.filter((s) => !decisions[s] && !changing[s] && isMeEmpty(me, s));
    saving(true);
    for (const section of eligible) {
      const payload = payloadFor(proposal, section);
      if (!payload) continue;
      const outcome = await saveMe(section, payload);
      if (!outcome.ok) break;
      setDecisions((d) => ({ ...d, [section]: "accepted" }));
    }
    saving(false);
  }, [changing, decisions, me, present, proposal, saveMe, saving]);

  const value: FillState = {
    proposal: active,
    hasResume,
    running,
    busy,
    saving,
    isChanging: (s) => changing[s] === true,
    setChanging,
    left,
    decisionOf: (s) => (!active || payloadFor(active, s) === null ? null : (decisions[s] ?? "open")),
    start,
    discard: () => {
      setProposal(null);
      setChangingState({});
    },
    accept,
    accepted: (s) => setDecisions((d) => ({ ...d, [s]: "accepted" })),
    toggleSkip: (s) => setDecisions((d) => (d[s] === "skipped" ? { ...d, [s]: undefined } : { ...d, [s]: "skipped" })),
    acceptAll,
    canAcceptAll: active !== null && present.some((s) => !decisions[s] && !changing[s] && isMeEmpty(me, s)),
  };

  return <FillContext.Provider value={value}>{children}</FillContext.Provider>;
}

/** Fill from resume. Hidden while a review is open and when there is no saved resume to read. */
export function FillButton({ primary = false, className }: { primary?: boolean; className?: string }) {
  const fill = useFill();
  const [noResume, setNoResume] = React.useState(false);
  if (fill.proposal) return null;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Button
        variant={primary ? "default" : "outline"}
        className="max-md:h-10"
        disabled={fill.running}
        onClick={() => {
          // With no saved resume there is nothing to read: say so, and make no request.
          if (!fill.hasResume) setNoResume(true);
          else void fill.start();
        }}
      >
        <FileText data-icon="inline-start" aria-hidden="true" />
        {fill.running ? "Reading your resume" : "Fill from resume"}
      </Button>
      {noResume && !fill.hasResume ? (
        <p role="status" className="text-sm text-muted-foreground">
          Save a resume in Settings first.{" "}
          <Link href="/settings" className="underline underline-offset-3 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            Open Settings
          </Link>
        </p>
      ) : null}
    </div>
  );
}

/** Above the tabs: the review's heading and its two buttons, or on a first visit the offer to start one. */
export function FillBanner({ me }: { me: MeDoc }) {
  const fill = useFill();
  const firstRun = FILL_SECTIONS.every((s) => isMeEmpty(me, s));

  if (fill.proposal) {
    return (
      <Card data-slot="me-fill-banner">
        <CardContent className="flex flex-col gap-3 md:flex-row md:items-center md:gap-4">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 className="text-sm font-semibold">Proposed from your resume</h2>
            <p className="max-w-prose text-muted-foreground">
              From your saved resume. Nothing is kept until you accept it, and the resume itself does not change.{" "}
              <span role="status">{leftText(fill.left)}</span>
            </p>
          </div>
          <div className="flex gap-2">
            <Button className="max-md:h-10 max-md:flex-1" disabled={fill.busy || !fill.canAcceptAll} onClick={() => void fill.acceptAll()}>
              Accept all
            </Button>
            <Button variant="outline" className="max-md:h-10 max-md:flex-1" disabled={fill.busy} onClick={fill.discard}>
              Discard
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!firstRun) return null;
  return (
    <Card data-slot="me-first-run">
      <CardContent className="flex flex-col gap-3 md:flex-row md:items-center md:gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 className="text-sm font-semibold">Fill your profile from your resume</h2>
          <p className="max-w-prose text-muted-foreground">
            Jobsmith reads your saved resume and proposes About, Experience, Skills and Education. You check each section before anything is kept.
          </p>
        </div>
        <FillButton primary className="md:flex-none" />
      </CardContent>
    </Card>
  );
}

/**
 * One proposed section: its content, a state line and Accept (Replace when it would overwrite),
 * Change and Skip. Change opens the section's own editor on the proposed values.
 */
export function ProposalCard({
  section,
  me,
  renderView,
  renderEditor,
}: {
  section: FillSection;
  me: MeDoc;
  renderView: (proposed: MeDoc) => React.ReactNode;
  renderEditor: (proposed: MeDoc, close: (saved: boolean) => void) => React.ReactNode;
}) {
  const fill = useFill();
  const headingId = React.useId();
  const changing = fill.isChanging(section);
  const decision = fill.decisionOf(section);
  if (!fill.proposal || decision === null) return null;

  // The document as it would be once this section is accepted.
  const proposed = { ...me, [section]: fill.proposal[section] ?? me[section] } as MeDoc;
  const replaces = isMeEmpty(me, section) === false;
  const label = SECTION_LABELS[section];
  const stateLabel = decision === "accepted" ? "Accepted" : decision === "skipped" ? "Skipped" : "Not checked yet";

  return (
    <Card role="region" aria-labelledby={headingId} data-slot="me-proposal" data-state={decision}>
      <CardHeader className="items-center">
        <CardTitle>
          <h2 id={headingId} className="text-sm font-semibold">
            {label}
          </h2>
        </CardTitle>
        <CardAction className="self-center">
          <span role="status" className={cn("inline-flex items-center gap-1.5 text-xs", decision === "accepted" ? "text-status-approved" : "text-muted-foreground")}>
            {decision === "accepted" ? <Check className="size-3" aria-hidden="true" /> : null}
            {stateLabel}
          </span>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {changing ? (
          <SavingContext.Provider value={fill.saving}>
            {renderEditor(proposed, (saved) => {
              fill.setChanging(section, false);
              if (saved) fill.accepted(section);
            })}
          </SavingContext.Provider>
        ) : (
          <>
            <div className={cn(decision === "skipped" && "opacity-50")}>{renderView(proposed)}</div>
            <div className="flex flex-wrap items-center gap-2 max-md:[&>button]:h-10 max-md:[&>button]:flex-1">
              <Button variant="outline" aria-pressed={decision === "accepted"} disabled={fill.busy || decision === "accepted"} onClick={() => void fill.accept(section)}>
                {replaces ? "Replace" : "Accept"}
              </Button>
              <Button variant="ghost" disabled={fill.busy || decision === "accepted"} onClick={() => fill.setChanging(section, true)}>
                Change
              </Button>
              <Button variant="ghost" aria-pressed={decision === "skipped"} disabled={fill.busy || decision === "accepted"} onClick={() => fill.toggleSkip(section)}>
                Skip
              </Button>
              {replaces && decision === "open" ? <span className="text-xs text-muted-foreground">Replaces what you have</span> : null}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
