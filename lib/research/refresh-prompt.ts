// The fixed wording of the "Copy refresh prompt" text (Milestone 23 Contract).
// Built from data already on the page and copied by the user; nothing is sent.
export function buildRefreshPrompt(input: {
  note: string | null;
  contextMd: string;
  document: { title: string; key: string; version: number; bodyMd: string };
}): string {
  const note = input.note?.trim() ? input.note.trim() : "No note.";
  const { title, key, version, bodyMd } = input.document;
  return [
    "You are updating a research document for a job search. Below are the job's context, a note for this refresh, and the document as it stands today.",
    "",
    "Write a complete new version of the document. Keep the sections that still apply, add sections for anything new you can find, and remove what is no longer true. Return the whole document as markdown, not a list of changes and not only the parts that changed. Put nothing before or after the document.",
    "",
    'State a fact only when you can source it, and give a link for each new claim. Where something is unknown, write "not stated".',
    "",
    "Note for this refresh:",
    note,
    "",
    `Document: ${title} (key ${key}, version ${version})`,
    "",
    "<context>",
    input.contextMd,
    "</context>",
    "",
    "<document>",
    bodyMd,
    "</document>",
  ].join("\n");
}
