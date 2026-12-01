// Builds a minimal valid single-font PDF with a correct cross-reference table,
// one text stream per page. A page string may hold several lines.
function escapePdf(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function pageStream(text: string): string {
  const lines = text.split("\n").filter((l) => l.length > 0);
  if (lines.length === 0) return "";
  const body = lines.map((l, i) => `${i === 0 ? "" : "T* "}(${escapePdf(l)}) Tj`).join("\n");
  return `BT\n/F1 11 Tf\n14 TL\n72 740 Td\n${body}\nET`;
}

export function buildPdf(options: { pages: string[]; encrypted?: boolean }): Uint8Array {
  const pages = options.pages.length > 0 ? options.pages : [""];
  const objects: string[] = [];
  // 1 catalog, 2 pages, 3 font, then a page and a content stream per page.
  const kids = pages.map((_, i) => `${4 + i * 2} 0 R`).join(" ");
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`;
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  pages.forEach((text, i) => {
    const pageId = 4 + i * 2;
    const streamId = pageId + 1;
    const stream = pageStream(text);
    objects[pageId] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${streamId} 0 R >>`;
    objects[streamId] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = out.length;
    out += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xref = out.length;
  out += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id++) {
    out += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  }
  const encrypt = options.encrypted ? " /Encrypt << /Filter /Standard /V 1 /R 2 >>" : "";
  out += `trailer\n<< /Size ${objects.length} /Root 1 0 R${encrypt} >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}
