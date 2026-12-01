import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export type ReportColumn = {
  id: string;
  header: string;
  align?: "right";
  /** `false` drops the column below the md breakpoint. */
  phone?: false;
};

export type ReportRow = { key: string; cells: ReactNode[] };

/**
 * A flat table for the inside of a white box: small muted headers, hairlines
 * between rows, no fill of its own (a filled table there would be a box in a
 * box). The first cell of each row is its header. Server-rendered: the cells
 * arrive as nodes, so nothing has to cross to the client.
 */
export function ReportTable({ label, columns, rows }: { label: string; columns: ReportColumn[]; rows: ReportRow[] }) {
  const cellClass = (col: ReportColumn, index: number) =>
    cn(
      col.align === "right" ? "ps-3 text-right tabular-nums" : index === columns.length - 1 ? "" : "pe-3",
      // Text straight after a number would read as one run, so it starts a step further in.
      col.align !== "right" && index > 0 && columns[index - 1].align === "right" && "ps-6",
      col.phone === false && "max-md:hidden",
    );
  return (
    <table aria-label={label} data-slot="report-table" className="w-full text-left text-sm">
      <thead className="text-xs text-muted-foreground">
        <tr>
          {columns.map((col, index) => (
            <th key={col.id} scope="col" className={cn("pb-1.5 font-medium", cellClass(col, index))}>
              {col.header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-border border-t border-border">
        {rows.map((row) => (
          <tr key={row.key}>
            {columns.map((col, index) =>
              index === 0 ? (
                <th key={col.id} scope="row" className={cn("min-w-0 py-2 font-normal break-words text-foreground", cellClass(col, index))}>
                  {row.cells[index]}
                </th>
              ) : (
                <td key={col.id} className={cn("py-2 text-foreground", cellClass(col, index))}>
                  {row.cells[index]}
                </td>
              ),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
