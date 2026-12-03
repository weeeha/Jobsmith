// The first-run tour: a short dialog of steps, opened by `?tour=1` on any app
// page. The welcome page lands there when it is saved or skipped, the demo
// sign-in and first-run setup land there, and Settings links to it. Nothing is
// stored about it, so it never opens on its own for an existing account.

export const TOUR_PARAM = "tour";
export const TOUR_PATH = "/board?tour=1";
// The last step's main button: the board with Add job open.
export const TOUR_FINISH_PATH = "/board?add=1";

export type TourIcon = "welcome" | "home" | "board" | "feed" | "prep" | "preferences" | "add";

export type TourStep = {
  id: string;
  icon: TourIcon;
  title: string;
  body: string;
  // Where the step's section lives in the navigation, shown as a small caption.
  where?: string;
};

export const TOUR_STEPS: readonly TourStep[] = [
  {
    id: "welcome",
    icon: "welcome",
    title: "Welcome to Jobsmith",
    body: "One place for your whole job search: every job you go after, its documents, your interview prep and what to do next. This takes about a minute.",
  },
  {
    id: "board",
    icon: "board",
    title: "Track every job on the Board",
    body: "Each job you save sits in one of seven stages, from Saved to Offer. Move a card to the next stage when the job moves forward.",
    where: "Board",
  },
  {
    id: "home",
    icon: "home",
    title: "Start the day on Home",
    body: "Home lists what needs you now, such as interviews in the next 72 hours and jobs that have waited too long, then a count per stage.",
    where: "Home",
  },
  {
    id: "feed",
    icon: "feed",
    title: "New roles come to the Feed",
    body: "Track a company from the Companies page and its new postings show up in the Feed, checked against your preferences. Save one and it lands on the Board.",
    where: "Feed and Companies",
  },
  {
    id: "prep",
    icon: "prep",
    title: "Prepare from the job page",
    body: "Open a job for its research, documents and interview prep. Answers and stories you want to reuse go to the Library, where you can drill them.",
    where: "Library",
  },
  {
    id: "preferences",
    icon: "preferences",
    title: "Keep your preferences current",
    body: "Titles, locations, pay and dealbreakers. New jobs are checked against them, and the fit score reads them with your resume.",
    where: "Preferences",
  },
  {
    id: "add",
    icon: "add",
    title: "Add your first job",
    body: "Paste a link to a posting, or its text, and Jobsmith fills in what it can. You can also type the company and role yourself.",
  },
];

/** The URL to go back to when the tour closes: the same page without `tour`. */
export function withoutTourParam(pathname: string, search: string): string {
  const params = new URLSearchParams(search);
  params.delete(TOUR_PARAM);
  const rest = params.toString();
  return rest === "" ? pathname : `${pathname}?${rest}`;
}
