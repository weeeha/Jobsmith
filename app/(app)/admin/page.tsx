import Link from "next/link";
import { adminOverview } from "@/lib/admin/runtime";
import { TASK_LABELS } from "@/lib/credits/usage";
import type { MeteredTask } from "@/lib/credits/costs";

export default async function AdminPage() {
  const data = await adminOverview();
  const week = data.signups.slice(-7);
  return (
    <div className="page-column flex flex-col gap-8 px-4 pt-5 pb-6 md:px-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="text-xl leading-7 font-semibold">Admin</h1>
        <Link href="/admin/users" className="text-sm font-medium text-text-accent underline underline-offset-4">
          Find an account
        </Link>
      </div>
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">Sign-ups, last 30 days</h2>
        <p className="text-sm text-muted-foreground">
          {data.signups.reduce((n, d) => n + d.signups, 0)} in all, {Math.round(data.verifiedShare * 100)} percent verified.
        </p>
        <table className="w-full max-w-md text-sm">
          <caption className="sr-only">Sign-ups in the last seven days</caption>
          <thead>
            <tr className="text-left text-muted-foreground">
              <th className="py-1 pr-4 font-medium">Day</th>
              <th className="py-1 pr-4 font-medium">Sign-ups</th>
              <th className="py-1 font-medium">Verified</th>
            </tr>
          </thead>
          <tbody>
            {week.map((d) => (
              <tr key={d.day} className="border-t border-border">
                <td className="py-1 pr-4">{d.day}</td>
                <td className="py-1 pr-4">{d.signups}</td>
                <td className="py-1">{d.verified}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="grid gap-2 text-sm sm:grid-cols-2">
        <h2 className="text-base font-semibold sm:col-span-2">Accounts</h2>
        <p>Active trials: {data.activeTrials}</p>
        <p>
          Paid: {data.paid.standard} Standard, {data.paid.plus} Plus
        </p>
        <p>
          Credits spent today: {data.creditsToday} of {data.globalCap}
        </p>
        <p>
          Deletion jobs: {data.deletions.pending} pending, {data.deletions.failed} failed
        </p>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">Credits spent this month, by task</h2>
        {data.monthByTask.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing yet.</p>
        ) : (
          <ul className="text-sm">
            {data.monthByTask.map((row) => (
              <li key={row.task}>
                {TASK_LABELS[row.task as MeteredTask] ?? row.task}: {row.credits}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">Failed generations today</h2>
        {data.failedToday.length === 0 ? (
          <p className="text-sm text-muted-foreground">None.</p>
        ) : (
          <ul className="text-sm">
            {data.failedToday.map((row) => (
              <li key={row.code}>
                {row.code}: {row.count}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
