import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { JobsHeader } from "@/components/jobs/jobs-header";
import { AddJobButton } from "@/components/jobs/add-job-button";
import { JobsCalendar } from "@/components/jobs/jobs-calendar";
import { RefreshOnFocus } from "@/components/refresh-on-focus";
import { calendarEvents, parseCalendarQuery } from "@/lib/jobs/calendar";
import { JOB_VIEWS, jobSetFrom } from "@/lib/jobs/views";
import { getProfile } from "@/lib/profile";
import { getActivePack } from "@/lib/packs/active";
import { vocabularyOf } from "@/lib/packs/vocabulary";
import { zonedDate } from "@/lib/time/zone";

// Add job here runs the Board's own action, whose worst path is about 23s
// (see the Board page).
export const maxDuration = 60;

export default async function JobsCalendarPage(props: PageProps<"/board/calendar">) {
  const user = await requireUser();
  const searchParams = await props.searchParams;
  const set = jobSetFrom(searchParams.view);
  const s = scopedFor(user.id);
  const vocabulary = vocabularyOf((await getActivePack(s)).pack);
  const companyNames = (await s.company.list()).map((c) => c.name);
  // Days and hours are the profile's (Settings), so a call reads the same
  // here as on Home and in the reminders, whatever zone the server runs in.
  const { timezone } = await getProfile(s);
  const today = zonedDate(new Date(), timezone);
  const query = parseCalendarQuery(searchParams.range, searchParams.date, today);
  const [stages, cards] = await Promise.all([s.stage.listTimed(), set === "active" ? s.opportunity.listBoard() : []]);
  const events = calendarEvents(
    stages,
    cards.map((card) => ({ id: card.id, slug: card.slug, role: card.roleTitle, company: card.companyName, nextAction: card.nextAction, nextActionAt: card.nextActionAt })),
    set,
    timezone,
  );

  return (
    <div className="px-4 pt-5 pb-6 md:flex md:flex-1 md:flex-col md:px-6">
      <JobsHeader
        view="calendar"
        set={set}
        hint={JOB_VIEWS.find((v) => v.id === "calendar")!.hint}
        action={<AddJobButton companyNames={companyNames} vocabulary={vocabulary} />}
      />
      <JobsCalendar query={query} events={events} set={set} today={today} />
      <RefreshOnFocus />
    </div>
  );
}
