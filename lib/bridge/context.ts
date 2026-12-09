import type { JobView } from "@/lib/pipeline/read";
import type { ArtifactMeta } from "@/lib/db/scoped";
import { PERSON_ROLE_LABELS } from "@/lib/pipeline/labels";
import type { RefreshRequest } from "@/lib/research/refresh";
import type { ContextLibrary, ContextPrep } from "./context-prep";

export type ContextInput = {
  view: JobView;
  companyDocuments: ArtifactMeta[];
  generatedAt: Date;
  prep: ContextPrep;
  library: ContextLibrary;
  /** Open refresh requests, from listRefreshRequests. */
  refreshRequests: RefreshRequest[];
  /** The active pack as `<id>@<version>`. */
  pack: string;
  /** The latest messages on the job, newest first, without bodies; absent reads as none. */
  messages?: ContextMessage[];
  /** How many messages the job has in all. */
  messageCount?: number;
};

export type ContextMessage = {
  sentAt: Date;
  direction: "in" | "out";
  channel: "email" | "linkedin" | "phone" | "other";
  counterpart: string;
  subject: string | null;
};

/** How many messages the context document lists. */
export const CONTEXT_MESSAGES = 10;

// A counterpart can be a bare address when no name was given; addresses stay
// out of this document, like a person's email above.
// Always one line: the name comes from mail, and a line break would let it start
// a heading or instruction outside the brief's fenced data.
export function counterpartLabel(counterpart: string): string {
  return counterpart.includes("@") ? "an email address" : oneLine(counterpart);
}

// A line of a list: line breaks collapse to spaces. Pipes stay, since these are
// lists and not table cells.
function oneLine(value: string): string {
  return value.replace(/\s*(?:\r\n|\r|\n)\s*/g, " ").trim();
}

function withStop(text: string): string {
  return /[.?!:;]$/.test(text) ? text : `${text}.`;
}

// Table cells are single-line and pipe-delimited, so any value placed inside
// one has its backslashes and pipes escaped (backslashes first, so "\|" in the
// value cannot turn into an escaped backslash and a live pipe) and its line
// breaks collapsed to spaces.
function escapeCell(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\r\n|\r|\n/g, " ");
}

// Picks a fence longer than the longest run of backticks already inside the
// text, so a posting that itself contains a fenced code block never closes
// the wrapping fence early. Plain text with no backticks gets the ordinary
// 3-backtick fence.
function fenceFor(text: string): string {
  const runs = text.match(/`+/g);
  const longestRun = runs ? Math.max(...runs.map((run) => run.length)) : 0;
  return "`".repeat(Math.max(longestRun + 1, 3));
}

export function buildContextDocument(input: ContextInput): string {
  const { view, companyDocuments, generatedAt, prep, library, refreshRequests, pack } = input;
  const messages = input.messages ?? [];
  const messageCount = input.messageCount ?? messages.length;
  const { opportunity, company, currentStage } = view;
  const lines: string[] = [];

  lines.push("---");
  lines.push("jobsmith: context/v1");
  lines.push(`slug: ${JSON.stringify(opportunity.slug)}`);
  lines.push(`company: ${JSON.stringify(company.name)}`);
  lines.push(`role: ${JSON.stringify(opportunity.roleTitle)}`);
  lines.push(`status: ${opportunity.status}`);
  lines.push(`current_stage: ${JSON.stringify(currentStage.label)}`);
  lines.push(`current_stage_kind: ${currentStage.kind}`);
  lines.push(`pack: ${pack}`);
  lines.push(`generated: ${generatedAt.toISOString()}`);
  lines.push("---");
  lines.push("");

  lines.push(`# ${opportunity.roleTitle} at ${company.name}`);
  lines.push("");

  lines.push("## Posting");
  lines.push("");
  if (opportunity.postingCapturedAt) {
    lines.push(`Captured ${opportunity.postingCapturedAt.toISOString()}.`);
    lines.push("");
  }
  if (opportunity.postingMd && opportunity.postingMd.length > 0) {
    const fence = fenceFor(opportunity.postingMd);
    lines.push(`${fence}markdown`);
    lines.push(opportunity.postingMd);
    lines.push(fence);
  } else {
    lines.push("No posting text saved.");
  }
  lines.push("");

  lines.push("## Stages");
  lines.push("");
  lines.push("| # | Kind | Label | Status | Date | People |");
  lines.push("|---|---|---|---|---|---|");
  for (const stage of view.stages) {
    const status = stage.id === currentStage.id ? "current" : stage.status;
    const date = stage.scheduledAt ?? stage.completedAt;
    const names = view.people
      .filter((link) => link.stageId === stage.id)
      .map((link) => link.person.name)
      .join(", ");
    lines.push(
      `| ${stage.position + 1} | ${stage.kind} | ${escapeCell(stage.label)} | ${status} | ${date ? date.toISOString() : ""} | ${escapeCell(names)} |`,
    );
  }
  lines.push("");

  lines.push("## People");
  lines.push("");
  if (view.people.length === 0) {
    lines.push("No people linked to this job.");
  } else {
    for (const link of view.people) {
      const person = link.person;
      let head = `- ${person.name}`;
      if (person.title) {
        head += `, ${person.title}`;
      }
      head += `. Role: ${PERSON_ROLE_LABELS[link.role]}.`;
      if (link.stageId) {
        const linkedStage = view.stages.find((stage) => stage.id === link.stageId);
        if (linkedStage) {
          head += ` Stage: ${linkedStage.label}.`;
        }
      }
      if (person.linkedinUrl) {
        head += ` LinkedIn: ${person.linkedinUrl}.`;
      }
      // A person's email never appears in this document: the CLI's context
      // file can end up copied into prompts and other places outside the
      // app, and email addresses do not belong there.
      lines.push(head);
      if (person.notesMd && person.notesMd.trim().length > 0) {
        lines.push("  Notes:");
        for (const noteLine of person.notesMd.split(/\r\n|\r|\n/)) {
          lines.push(`  ${noteLine}`);
        }
      }
    }
  }
  lines.push("");

  lines.push("## Messages");
  lines.push("");
  if (messages.length === 0) {
    lines.push("No messages filed on this job.");
  } else {
    for (const m of messages) {
      const way = m.direction === "in" ? "from" : "to";
      const subject = m.subject ? ` ${withStop(oneLine(m.subject))}` : "";
      lines.push(`- ${m.sentAt.toISOString().slice(0, 10)}, ${way} ${oneLine(counterpartLabel(m.counterpart))}, ${m.channel}.${subject}`);
    }
    lines.push("");
    const shown = messages.length < messageCount ? `The latest ${messages.length} of ${messageCount} messages. ` : "";
    lines.push(`${shown}Read the bodies with list_messages.`);
  }
  lines.push("");

  // Preferences has no input to read yet: it is a fixed placeholder section
  // until a later milestone adds real preference data.
  lines.push("## Preferences");
  lines.push("");
  lines.push("No preferences saved yet.");
  lines.push("");

  lines.push("## Artifacts");
  lines.push("");
  const rows: { doc: ArtifactMeta; scopeTag: "job" | "company" }[] = [
    ...[...view.documents].sort((a, b) => a.key.localeCompare(b.key)).map((doc) => ({ doc, scopeTag: "job" as const })),
    ...[...companyDocuments].sort((a, b) => a.key.localeCompare(b.key)).map((doc) => ({ doc, scopeTag: "company" as const })),
  ];
  if (rows.length === 0) {
    lines.push("No artifacts yet.");
  } else {
    lines.push("| Key | Kind | Scope | Stage | Version | Updated |");
    lines.push("|---|---|---|---|---|---|");
    for (const { doc, scopeTag } of rows) {
      const linkedStage = doc.stageId ? view.stages.find((stage) => stage.id === doc.stageId) : undefined;
      const stageLabel = linkedStage ? linkedStage.label : "";
      lines.push(
        `| ${escapeCell(doc.key)} | ${doc.kind} | ${scopeTag} | ${escapeCell(stageLabel)} | ${doc.version} | ${doc.updatedAt.toISOString()} |`,
      );
    }
  }
  lines.push("");

  lines.push("## Refresh requests");
  lines.push("");
  if (refreshRequests.length === 0) {
    lines.push("No refresh requests.");
  } else {
    lines.push("Write a complete new version of each document under the same key and push it.");
    lines.push("");
    lines.push("| Key | Kind | Scope | Version | Requested | Note |");
    lines.push("|---|---|---|---|---|---|");
    for (const r of refreshRequests) {
      const scopeTag = r.scope === "company" ? "company" : "job";
      lines.push(
        `| ${escapeCell(r.key)} | ${r.kind} | ${scopeTag} | ${r.version} | ${r.requestedAt.toISOString()} | ${escapeCell(r.note)} |`,
      );
    }
  }
  lines.push("");

  lines.push("## Prep");
  lines.push("");
  if (prep.banks.length === 0) {
    lines.push("No question banks parsed yet.");
    lines.push("");
  } else {
    for (const bank of prep.banks) {
      lines.push(`### ${oneLine(bank.title)} (${bank.key})`);
      lines.push("");
      for (const q of bank.questions) {
        const section = q.section ? ` Section: ${oneLine(q.section)}.` : "";
        const drilled = q.lastDrilledAt ? q.lastDrilledAt.toISOString().slice(0, 10) : "never";
        lines.push(`- ${q.number}. ${withStop(oneLine(q.question))}${section} Mark: ${q.level ?? "none"}. Last drilled: ${drilled}.`);
      }
      lines.push("");
    }
  }

  lines.push("## Library");
  lines.push("");
  if (library.items.length === 0) {
    lines.push("No library items yet.");
  } else {
    for (const item of library.items) {
      const tags = item.tags.length > 0 ? item.tags.map(oneLine).join(", ") : "none";
      lines.push(`- ${oneLine(item.title)} (${item.kind}). Tags: ${tags}.`);
    }
  }
  lines.push("");

  return lines.join("\n");
}
