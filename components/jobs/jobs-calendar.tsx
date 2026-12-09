import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { SegmentedLinks } from "@/components/jobs/segmented-links";
import {
  EVENT_WORDS,
  WEEKDAYS,
  calendarHref,
  dayName,
  eventName,
  eventShort,
  eventsByDate,
  monthDays,
  monthName,
  rangeTitle,
  shiftAnchor,
  weekDays,
  type CalendarDay,
  type CalendarEvent,
  type CalendarQuery,
  type EventKind,
} from "@/lib/jobs/calendar";
import type { JobSet } from "@/lib/jobs/views";
import { cn } from "@/lib/utils";

// Each kind has its own dot shape, not only its own colour: a filled blue dot
// for a call, a ring for a next action, a filled grey dot for a done call,
// and done calls are also struck through. The words are in each link's name.
const DOT: Record<EventKind, string> = {
  call: "bg-accent-info",
  next: "ring-2 ring-inset ring-muted-foreground",
  done: "bg-text-tertiary",
};
const CHIP: Record<EventKind, string> = {
  call: "bg-card font-medium text-foreground shadow-lift dark:bg-surface-secondary dark:shadow-none",
  next: "text-foreground hover:bg-surface-hover",
  done: "text-muted-foreground line-through hover:bg-surface-hover",
};
const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-ring";

function Dot({ kind, className }: { kind: EventKind; className?: string }) {
  return <span aria-hidden="true" className={cn("size-2 flex-none rounded-full", DOT[kind], className)} />;
}

function Legend() {
  return (
    <ul aria-label="Key" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
      {(["call", "next", "done"] as const).map((kind) => (
        <li key={kind} className="inline-flex items-center gap-1.5">
          <Dot kind={kind} />
          {kind === "next" ? "Follow-up or next action" : EVENT_WORDS[kind]}
        </li>
      ))}
    </ul>
  );
}

function EventChip({ event }: { event: CalendarEvent }) {
  return (
    <Link
      href={`/jobs/${event.slug}`}
      title={eventName(event)}
      aria-label={eventName(event)}
      className={cn("flex min-h-6 items-center gap-1.5 rounded-md px-1.5 py-0.5 text-xs", CHIP[event.kind], FOCUS)}
    >
      <Dot kind={event.kind} />
      <span className="min-w-0 truncate">{eventShort(event)}</span>
    </Link>
  );
}

function DayNumber({ day }: { day: CalendarDay }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs tabular-nums",
        day.isToday ? "bg-primary font-semibold text-primary-foreground" : day.inRange ? "text-foreground" : "text-muted-foreground",
      )}
    >
      {day.day}
    </span>
  );
}

function dayLabel(day: CalendarDay, events: CalendarEvent[]): string {
  const count = events.length === 0 ? "" : `, ${events.length} ${events.length === 1 ? "item" : "items"}`;
  return `${dayName(day.date)}${day.isToday ? ", today" : ""}${count}`;
}

function MonthGrid({ days, byDate }: { days: CalendarDay[]; byDate: Map<string, CalendarEvent[]> }) {
  return (
    <div className="rounded-well bg-card shadow-lift md:flex md:flex-1 md:flex-col dark:shadow-none">
      <div aria-hidden="true" className="grid grid-cols-7 border-b border-border">
        {WEEKDAYS.map((weekday) => (
          <span key={weekday} className="px-2 py-1.5 text-xs font-medium text-muted-foreground max-md:text-center">
            {weekday}
          </span>
        ))}
      </div>
      <ol className="grid grid-cols-7 auto-rows-fr md:flex-1">
        {days.map((day, index) => {
          const events = byDate.get(day.date) ?? [];
          return (
            <li
              key={day.date}
              aria-label={dayLabel(day, events)}
              className={cn(
                "flex min-h-12 flex-col gap-1 p-1 md:min-h-26 md:p-1.5",
                index >= 7 && "border-t border-border",
                index % 7 !== 0 && "border-l border-border",
              )}
            >
              <span className="max-md:self-center">
                <DayNumber day={day} />
              </span>
              {/* Wide: one chip per item. Narrow: up to three dots, and the
                  day's items are listed in full under the grid. */}
              <ul className="hidden flex-col gap-0.5 md:flex">
                {events.map((event) => (
                  <li key={event.id}>
                    <EventChip event={event} />
                  </li>
                ))}
              </ul>
              {events.length > 0 ? (
                <span aria-hidden="true" className="flex justify-center gap-0.5 md:hidden">
                  {events.slice(0, 3).map((event) => (
                    <Dot key={event.id} kind={event.kind} className="size-1.5" />
                  ))}
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function EventCard({ event }: { event: CalendarEvent }) {
  return (
    <Link
      href={`/jobs/${event.slug}`}
      aria-label={eventName(event)}
      className={cn("block rounded-lg bg-card px-2.5 py-2 shadow-lift hover:shadow-lift-hover dark:shadow-none dark:hover:bg-surface-secondary", FOCUS)}
    >
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Dot kind={event.kind} />
        {event.time ?? EVENT_WORDS[event.kind]}
      </span>
      <span className={cn("mt-0.5 block text-sm font-medium break-words", event.kind === "done" && "text-muted-foreground line-through")}>
        {event.what}
      </span>
      <span className="block text-xs break-words text-muted-foreground">{event.job}</span>
    </Link>
  );
}

function WeekColumns({ days, byDate }: { days: CalendarDay[]; byDate: Map<string, CalendarEvent[]> }) {
  return (
    <ol className="grid grid-cols-1 gap-x-2 md:grid-cols-7">
      {days.map((day) => {
        const events = byDate.get(day.date) ?? [];
        return (
          <li
            key={day.date}
            aria-label={dayLabel(day, events)}
            className="flex gap-3 border-t border-border py-2.5 md:min-h-96 md:flex-col md:gap-2"
          >
            <p className="w-12 flex-none md:w-auto">
              <span className="block text-xs text-muted-foreground">{day.weekday}</span>
              <span className={cn("block text-lg font-semibold tabular-nums", day.isToday && "underline underline-offset-4")}>
                {day.day}
                {day.isToday ? <span className="sr-only">, today</span> : null}
              </span>
            </p>
            {events.length > 0 ? (
              <ul className="flex min-w-0 flex-1 flex-col gap-1.5">
                {events.map((event) => (
                  <li key={event.id}>
                    <EventCard event={event} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="self-center text-xs text-muted-foreground md:self-start">Nothing</p>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** Under the month grid on a phone: each day that has something, in full. */
function MonthAgenda({ days, byDate, query }: { days: CalendarDay[]; byDate: Map<string, CalendarEvent[]>; query: CalendarQuery }) {
  const busy = days.filter((day) => day.inRange && (byDate.get(day.date)?.length ?? 0) > 0);
  if (busy.length === 0) {
    return <p className="mt-3 text-sm text-muted-foreground md:hidden">Nothing in {monthName(query.anchor)}.</p>;
  }
  return (
    <ol className="mt-4 flex flex-col gap-4 md:hidden">
      {busy.map((day) => (
        <li key={day.date}>
          <h3 className="text-sm font-semibold">
            {dayName(day.date)}
            {day.isToday ? <span className="font-normal text-muted-foreground">, today</span> : null}
          </h3>
          <ul className="mt-1.5 flex flex-col gap-1.5">
            {byDate.get(day.date)!.map((event) => (
              <li key={event.id}>
                <EventCard event={event} />
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}

const STEP = cn(buttonVariants({ variant: "outline", size: "icon" }), "max-md:size-11");

export function JobsCalendar({
  query,
  events,
  set,
  today,
}: {
  query: CalendarQuery;
  events: CalendarEvent[];
  set: JobSet;
  /** The profile zone's today, "YYYY-MM-DD". */
  today: string;
}) {
  const byDate = eventsByDate(events);
  const days = query.range === "month" ? monthDays(query.anchor, today) : weekDays(query.anchor, today);
  const unit = query.range === "month" ? "month" : "week";
  const prev = { ...query, anchor: shiftAnchor(query, -1) };
  const next = { ...query, anchor: shiftAnchor(query, 1) };
  const inView = days.some((day) => day.date === today);

  return (
    <section aria-labelledby="calendar-title" className="mt-4 flex flex-col gap-3 md:flex-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 id="calendar-title" className="min-w-40 text-base font-semibold">
          {rangeTitle(query)}
        </h2>
        <div className="flex items-center gap-1">
          <Link href={calendarHref(prev, set)} aria-label={`Previous ${unit}`} className={STEP}>
            <ChevronLeft aria-hidden="true" />
          </Link>
          <Link href={calendarHref(next, set)} aria-label={`Next ${unit}`} className={STEP}>
            <ChevronRight aria-hidden="true" />
          </Link>
          {inView ? null : (
            <Link href={calendarHref({ ...query, anchor: today }, set)} className={cn(buttonVariants({ variant: "outline" }), "max-md:h-11")}>
              Today
            </Link>
          )}
        </div>
        <SegmentedLinks
          label="Range"
          links={(["month", "week"] as const).map((range) => ({
            href: calendarHref({ range, anchor: query.anchor }, set),
            label: range === "month" ? "Month" : "Week",
            current: query.range === range,
          }))}
        />
        <span className="flex-1" />
        <Legend />
      </div>
      {query.range === "month" ? (
        <>
          <MonthGrid days={days} byDate={byDate} />
          <MonthAgenda days={days} byDate={byDate} query={query} />
        </>
      ) : (
        <WeekColumns days={days} byDate={byDate} />
      )}
    </section>
  );
}
