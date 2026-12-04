import Link from "next/link";
import { adminSearch } from "@/lib/admin/runtime";
import { LocalTime } from "@/components/local-time";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

export default async function AdminUsersPage(props: PageProps<"/admin/users">) {
  const searchParams = await props.searchParams;
  const term = typeof searchParams.q === "string" ? searchParams.q : "";
  const users = await adminSearch(term);
  return (
    <div className="page-column flex flex-col gap-6 px-4 pt-5 pb-6 md:px-6">
      <h1 className="text-xl leading-7 font-semibold">Accounts</h1>
      <form method="get" className="flex max-w-md items-end gap-2">
        <div className="flex flex-1 flex-col gap-1.5">
          <Label htmlFor="admin-search">Email contains</Label>
          <Input id="admin-search" name="q" defaultValue={term} autoComplete="off" />
        </div>
        <Button type="submit" variant="outline">
          Search
        </Button>
      </form>
      <ul className="flex flex-col divide-y divide-border text-sm">
        {users.map((u) => (
          <li key={u.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
            <Link href={`/admin/users/${u.id}`} className="min-w-0 break-all font-medium text-text-accent underline underline-offset-4">
              {u.email}
            </Link>
            <span className="text-muted-foreground">
              {u.plan ?? "no plan"}
              {u.verified ? "" : ", not verified"}
              {u.suspended ? ", suspended" : ""}, joined <LocalTime value={u.createdAt} />
            </span>
          </li>
        ))}
        {users.length === 0 ? <li className="py-2 text-muted-foreground">No accounts match.</li> : null}
      </ul>
    </div>
  );
}
