import Link from "next/link";
import { SourceLink } from "@/components/source-link";

// No session, no analytics and no third-party script: the legal pages are
// read by people who have not signed in.
export default function PublicLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-2xl flex-col gap-8 px-4 py-8 sm:px-6">
      <header>
        <Link href="/login" className="text-sm font-medium underline-offset-4 hover:underline">
          Jobsmith
        </Link>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="flex flex-wrap gap-4 text-xs text-muted-foreground">
        <Link href="/privacy" className="underline underline-offset-4 hover:text-foreground">
          Privacy
        </Link>
        <Link href="/terms" className="underline underline-offset-4 hover:text-foreground">
          Terms
        </Link>
        <SourceLink />
      </footer>
    </div>
  );
}
