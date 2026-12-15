import { DOMParser } from "linkedom";
import { type Result, ok, fail } from "@/lib/result";

// Any <!DOCTYPE ...>, with an internal subset in brackets, is cut before parsing so no
// declared entity can expand (spec 7). Nested brackets in the subset are covered by the
// non-greedy match up to the first "]>" or the plain ">" of a doctype with no subset.
const DOCTYPE = /<!DOCTYPE[^[>]*(\[[\s\S]*?\]\s*)?>/gi;

export function stripDoctype(text: string): string {
  return text.replace(DOCTYPE, "");
}

export type XmlDoc = ReturnType<DOMParser["parseFromString"]>;
export type XmlElement = NonNullable<XmlDoc["documentElement"]>;

export function parseXml(text: string): Result<XmlDoc, "unreadable"> {
  const body = stripDoctype(text).trim();
  if (!body.startsWith("<")) return fail("unreadable", "unreadable");
  try {
    const doc = new DOMParser().parseFromString(body, "text/xml");
    if (!doc.documentElement) return fail("unreadable", "unreadable");
    return ok(doc);
  } catch {
    return fail("unreadable", "unreadable");
  }
}

// Child elements by tag name, namespace prefix included ("dc:creator"), case-insensitive.
export function childrenNamed(el: XmlElement, ...names: string[]): XmlElement[] {
  const wanted = names.map((n) => n.toLowerCase());
  return Array.from(el.children as Iterable<XmlElement>).filter((c) => wanted.includes(String(c.tagName).toLowerCase()));
}

export function childText(el: XmlElement, ...names: string[]): string | null {
  for (const name of names) {
    const [child] = childrenNamed(el, name);
    const text = child?.textContent?.trim();
    if (text) return text;
  }
  return null;
}
