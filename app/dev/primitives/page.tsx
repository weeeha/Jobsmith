import { notFound } from "next/navigation";

import { PrimitivesDemo } from "./primitives-demo";

export const metadata = { title: "Primitives" };

// A development page for the floating panel, company logo and person avatar,
// so they can be looked at and tested before a screen uses them. Never served
// in production; signed-in only like every /dev page (proxy.ts).
export default function PrimitivesPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <PrimitivesDemo />;
}
