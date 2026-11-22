import { notFound } from "next/navigation";
import { Markdown } from "@/components/markdown";
import { features } from "@/lib/hosted/features";
import { loadLegalMarkdown } from "@/lib/legal/page";

export const dynamic = "force-dynamic";

export const metadata = { title: "Privacy" };

export default function PrivacyPage() {
  if (!features().legal) notFound();
  return (
    <article className="flex flex-col gap-4">
      <h1 className="font-heading text-2xl font-medium">Privacy</h1>
      <Markdown source={loadLegalMarkdown("privacy")} headingBase={2} />
    </article>
  );
}
