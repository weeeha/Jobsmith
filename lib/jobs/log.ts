// Step names and counts only: no address, no id list, no document text.
export function logJobs(line: { step: string; handled: number; ms: number; error?: string }): void {
  console.info("[jobs]", JSON.stringify(line));
}
