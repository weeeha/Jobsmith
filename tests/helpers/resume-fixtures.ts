import { buildPdf } from "./pdf";
import { buildZip } from "./zip";

// Fictional. The person, the employers and every role below are invented and
// carry no pay figures.
export function northwindResume(): string {
  return [
    "# Riley Example",
    "",
    "Product designer based in Montreal. Designs tools for logistics teams.",
    "",
    "## Experience",
    "",
    "### Senior Product Designer, Northwind Traders",
    "",
    "- Led the redesign of the shipment tracking dashboard for warehouse staff.",
    "- Ran weekly usability sessions with dispatchers and turned findings into prototypes.",
    "- Built a shared component library used by four product squads.",
    "",
    "### Product Designer, Lumen Freight",
    "",
    "- Shipped a mobile check-in flow for drivers across three depots.",
    "- Partnered with engineering to cut the booking form from nine steps to four.",
    "",
    "## Education",
    "",
    "BA Visual Communication, Example University",
    "",
    "## Skills",
    "",
    "Interaction design, prototyping, user research, design systems",
    "",
  ].join("\n");
}

function plainLines(markdown: string): string[] {
  return markdown
    .split("\n")
    .map((l) => l.replace(/^#{1,6}\s+/, "").replace(/^-\s+/, "- "))
    .filter((l) => l.trim().length > 0);
}

export function buildResumePdf(): Uint8Array {
  const lines = plainLines(northwindResume());
  const pages: string[] = [];
  for (let i = 0; i < lines.length; i += 40) pages.push(lines.slice(i, i + 40).join("\n"));
  return buildPdf({ pages });
}

export function buildScannedPdf(): Uint8Array {
  return buildPdf({ pages: ["", ""] });
}

export function buildEncryptedPdf(): Uint8Array {
  return buildPdf({ pages: [plainLines(northwindResume()).join("\n")], encrypted: true });
}

function xmlEscape(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function paragraphs(markdown: string): string {
  const out: string[] = [];
  for (const raw of markdown.split("\n")) {
    if (raw.trim().length === 0) continue;
    const heading = /^(#{1,3})\s+(.*)$/.exec(raw);
    const bullet = /^-\s+(.*)$/.exec(raw);
    const style = heading ? `Heading${heading[1].length}` : bullet ? "ListBullet" : null;
    const text = heading ? heading[2] : bullet ? bullet[1] : raw;
    const list = bullet ? '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>' : "";
    const props = style ? `<w:pPr><w:pStyle w:val="${style}"/>${list}</w:pPr>` : "";
    out.push(`<w:p>${props}<w:r><w:t xml:space="preserve">${xmlEscape(text)}</w:t></w:r></w:p>`);
  }
  return out.join("");
}

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const MAIN_DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml";
const MAIN_DOCM = "application/vnd.ms-word.document.macroEnabled.main+xml";

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${NS}>${[
  ["Heading1", "heading 1"],
  ["Heading2", "heading 2"],
  ["Heading3", "heading 3"],
  ["ListBullet", "List Bullet"],
]
  .map(([id, name]) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/></w:style>`)
  .join("")}</w:styles>`;

function wordZip(text: string, mainType: string, extra: { name: string; data: Uint8Array }[] = []): Uint8Array {
  const enc = new TextEncoder();
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${mainType}"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/></Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
  const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/></Relationships>`;
  const numbering = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering ${NS}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="-"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${paragraphs(text)}</w:body></w:document>`;
  return buildZip([
    { name: "[Content_Types].xml", data: enc.encode(contentTypes) },
    { name: "_rels/.rels", data: enc.encode(rels) },
    { name: "word/document.xml", data: enc.encode(document) },
    { name: "word/_rels/document.xml.rels", data: enc.encode(docRels) },
    { name: "word/styles.xml", data: enc.encode(STYLES) },
    { name: "word/numbering.xml", data: enc.encode(numbering) },
    ...extra,
  ]);
}

export function buildDocx(text: string): Uint8Array {
  return wordZip(text, MAIN_DOCX);
}

// A macro-enabled document: its main part type names macroEnabled and it
// carries a vbaProject.bin entry.
export function buildDocm(text: string): Uint8Array {
  return wordZip(text, MAIN_DOCM, [{ name: "word/vbaProject.bin", data: new Uint8Array([1, 2, 3, 4]) }]);
}
