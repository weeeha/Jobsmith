import { closeRows, type CloseRow } from "./closes";
import { companyRows, type CompanyRow } from "./companies";
import { selectCohort } from "./cohort";
import { stageDays, type StageDaysRow } from "./durations";
import { reachBySource, reachRows, type ReachRow, type SourceReach } from "./reach";
import { responseSummary, type ResponseSummary } from "./response";
import { responseByCv, responseBySource, type RateRow } from "./splits";
import { type Conversion, type FunnelInput, type FunnelWindow } from "./types";
import { weeklyBars, type WeeklyBars } from "./weekly";

export type FunnelTiles = { jobs: number; applied: number; interviews: number; offers: number; responseRate: Conversion };

export type FunnelReport = {
  window: FunnelWindow;
  searchStartedOn: string | null;
  tiles: FunnelTiles;
  reached: ReachRow[];
  reachedBySource: SourceReach[];
  stageDays: StageDaysRow[];
  response: ResponseSummary;
  weekly: WeeklyBars;
  responseBySource: RateRow[];
  responseByCv: RateRow[];
  closes: CloseRow[];
  companies: CompanyRow[];
  /** Task 52 fills this; null until the Debriefs section exists. */
  debriefs: null;
};

/** The whole page from plain rows. No database, no clock: `input.now` is the only time. */
export function buildFunnelReport(input: FunnelInput): FunnelReport {
  const facts = selectCohort(input);
  const response = responseSummary(facts, input.now, input.lastEventAt);
  return {
    window: input.window,
    searchStartedOn: input.searchStartedOn,
    tiles: {
      jobs: facts.length,
      applied: facts.filter((f) => f.rank >= 1).length,
      interviews: facts.filter((f) => f.rank >= 2).length,
      offers: facts.filter((f) => f.rank >= 6).length,
      responseRate: response.rate,
    },
    reached: reachRows(facts),
    reachedBySource: reachBySource(facts),
    stageDays: stageDays(facts),
    response,
    weekly: weeklyBars(facts, input.timeZone),
    responseBySource: responseBySource(facts, input.now, input.lastEventAt),
    responseByCv: responseByCv(facts, input.now, input.lastEventAt, input.sentKinds),
    closes: closeRows(facts),
    companies: companyRows(facts, input.now),
    debriefs: null,
  };
}
