import Link from "next/link";

// Same shell as the review notice on the job page. Hosted's later wording for
// a generated version changes only the first sentence below.
export function CarryBanner(props: {
  latestVersion: number;
  baseVersion: number;
  origin: "pushed" | "generated";
  href: string;
}): React.ReactElement {
  const verb = props.origin === "generated" ? "generated" : "pushed";
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border bg-muted p-3 text-sm">
      <p className="text-foreground">
        {`Version ${props.latestVersion} was ${verb} after you edited version ${props.baseVersion}.`}
      </p>
      <Link href={props.href} className="text-foreground underline underline-offset-4">
        {`Carry your edits into version ${props.latestVersion}.`}
      </Link>
    </div>
  );
}
