"use client";

import * as React from "react";

import { Button } from "@/components/ui/button";
import { AddJobDialog } from "@/components/board/add-job-dialog";
import type { StageVocabulary } from "@/lib/packs/vocabulary";

/**
 * "Add job" on the Table and Calendar: the Board's own dialog, opened in
 * place. The Board keeps its own button (it portals it into the header), since
 * its `?add=1` landing and focus return are tied to it.
 */
export function AddJobButton({ companyNames, vocabulary }: { companyNames: string[]; vocabulary: StageVocabulary }) {
  const [open, setOpen] = React.useState(false);

  return (
    <>
      <Button type="button" className="h-11 px-4 md:h-8 md:px-2.5" onClick={() => setOpen(true)}>
        Add job
      </Button>
      <AddJobDialog open={open} onOpenChange={setOpen} companyNames={companyNames} vocabulary={vocabulary} />
    </>
  );
}
