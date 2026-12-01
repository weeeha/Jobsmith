import { notFound } from "next/navigation";
import { adminDetail } from "@/lib/admin/runtime";
import { LocalTime } from "@/components/local-time";
import { CompForm, SuspendForm } from "@/components/admin/admin-forms";

export default async function AdminUserPage(props: PageProps<"/admin/users/[id]">) {
  const { id } = await props.params;
  const detail = await adminDetail(id);
  if (!detail) notFound();
  const suspended = detail.account?.suspendedAt != null;
  return (
    <div className="flex max-w-5xl flex-col gap-8 px-4 pt-5 pb-6 md:px-6">
      <div className="flex flex-col gap-1">
        <h1 className="break-all text-xl leading-7 font-semibold">{detail.user.email}</h1>
        <p className="text-sm text-muted-foreground">
          {detail.user.verified ? "Verified" : "Not verified"}, joined <LocalTime value={detail.user.createdAt} />
          {detail.subscription ? `, ${detail.subscription.plan} (${detail.subscription.status})` : ""}
          {detail.account ? `, ${detail.account.allowance} allowance and ${detail.account.bonus} bonus credits` : ""}
          {suspended ? `, suspended for ${detail.account?.suspendedReason}` : ""}
        </p>
      </div>
      <div className="grid gap-8 md:grid-cols-2">
        <CompForm userId={detail.user.id} />
        <SuspendForm userId={detail.user.id} suspended={suspended} />
      </div>
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">Ledger, last {detail.ledger.length}</h2>
        <ul className="divide-y divide-border text-sm">
          {detail.ledger.map((r, i) => (
            <li key={i} className="flex flex-wrap justify-between gap-x-4 py-1">
              <span>
                {r.kind} {r.bucket} {r.delta > 0 ? `+${r.delta}` : r.delta}
                {r.task ? `, ${r.task}` : ""}
              </span>
              <span className="text-muted-foreground">
                balance {r.balanceAfter}, {r.actor}, <LocalTime value={r.createdAt} mode="datetime" />
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">Generations, last {detail.generations.length}</h2>
        <ul className="divide-y divide-border text-sm">
          {detail.generations.map((g, i) => (
            <li key={i} className="flex flex-wrap justify-between gap-x-4 py-1">
              <span>
                {g.task}, {g.status}
                {g.errorCode ? ` (${g.errorCode})` : ""}, {g.credits} credits
              </span>
              <span className="text-muted-foreground">
                {g.modelId ?? "no model"}, {g.inputTokens ?? 0} in, {g.outputTokens ?? 0} out, {g.ms ?? 0} ms
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
