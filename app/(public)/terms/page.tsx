import { notFound } from "next/navigation";
import { Markdown } from "@/components/markdown";
import { features } from "@/lib/hosted/features";
import { loadLegalMarkdown } from "@/lib/legal/page";

export const dynamic = "force-dynamic";

export const metadata = { title: "Terms" };

export default function TermsPage() {
  if (!features().legal) notFound();
  return (
    <article className="flex flex-col gap-4">
      <h1 className="font-heading text-2xl font-medium">Terms</h1>
      <Markdown source={loadLegalMarkdown("terms")} headingBase={2} />
    </article>
  );
}
