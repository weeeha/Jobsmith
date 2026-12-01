export type Rendered = { subject: string; text: string; html: string };

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// The html is the text in minimal markup: paragraphs, with each address turned
// into a plain link. No images, no tracking, no remote styles.
export function htmlFromText(text: string): string {
  const paragraphs = text
    .split("\n\n")
    .map((block) => {
      const escaped = escapeHtml(block).replace(
        /https?:\/\/[^\s<>]+/g,
        (url) => `<a href="${url}">${url}</a>`,
      );
      return `<p>${escaped.replace(/\n/g, "<br>")}</p>`;
    })
    .join("\n");
  return `<!doctype html><html><body>\n${paragraphs}\n</body></html>`;
}

export function render(subject: string, text: string): Rendered {
  return { subject, text, html: htmlFromText(text) };
}
