"use client";

import * as React from "react";

import { TableView } from "@/components/super-ai/table-view";
import type { ColumnDef, ViewItem } from "@/components/super-ai/data-views-shared";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * A chart and its table twin. The chart is `aria-hidden`; the twin holds the
 * same numbers and is visually hidden until the Table button is pressed, which
 * hides the chart in turn. Screen readers always get the table.
 */
export function ChartWithTable<T extends ViewItem>({
  title,
  columns,
  rows,
  children,
}: {
  title: string;
  columns: ColumnDef<T>[];
  rows: T[];
  children: React.ReactNode;
}) {
  const [showTable, setShowTable] = React.useState(false);
  const tableId = React.useId();
  return (
    <div data-slot="chart-with-table" className="flex flex-col gap-3">
      <div className="flex justify-end">
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-pressed={showTable}
          aria-controls={tableId}
          aria-label={`Table for ${title}`}
          onClick={() => setShowTable((v) => !v)}
        >
          Table
        </Button>
      </div>
      <div aria-hidden="true" data-slot="chart" className={cn(showTable && "hidden")}>
        {children}
      </div>
      <div id={tableId} data-slot="table-twin" role="region" aria-label={`${title}, as a table`} className={cn(!showTable && "sr-only")}>
        {/* Hidden, the twin sits in a 1px clip: a scroll container there is a keyboard trap axe rightly flags, so it only scrolls once shown. */}
        <TableView items={rows} columns={columns} className={showTable ? undefined : "overflow-visible"} />
      </div>
    </div>
  );
}
