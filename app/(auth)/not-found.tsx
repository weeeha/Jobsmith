import Link from "next/link";

// Shown when /setup is opened after the first account exists. Next's default
// 404 has no landmark, which axe reports, and this group has no layout that
// supplies one.
export default function AuthNotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="font-heading text-base leading-snug font-medium">This page could not be found</h1>
      <p className="text-sm text-muted-foreground">Setup only runs once, before the first account exists.</p>
      <Link href="/login" className="text-sm text-primary underline-offset-4 hover:underline">
        Go to sign in
      </Link>
    </main>
  );
}
