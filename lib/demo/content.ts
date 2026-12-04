// The fictional content a demo copy gets on top of the six seed jobs: company
// details, eight more jobs, people, documents, messages and Feed roles. Every company,
// person and posting here is invented, and every address ends in `.example`,
// a reserved name that can never resolve.
import type { ArtifactKind } from "@/lib/artifacts/kinds";
import type { ClosedReason, PersonRole, StageFormat, WorkMode } from "@/lib/pipeline/values";
import type { StageKind } from "@/lib/pipeline/kinds";
import type { MessageChannel, MessageDirection } from "@/lib/db/schema/message";

export type DemoCompany = {
  name: string;
  domain: string;
  industry: string;
  hq: string;
  size: string | null;
  /** One company is left without a description, so the "add one" state is on show. */
  summary: string | null;
  notesMd?: string;
};

export const DEMO_COMPANIES: DemoCompany[] = [
  {
    name: "Acme Robotics",
    domain: "acme-robotics.example",
    industry: "Robotics",
    hq: "Boston and Rotterdam",
    size: "200 to 500 people",
    summary: "Builds picking robots and the fleet software warehouses use to run them.",
    notesMd: "Met their design lead at a meetup in October. The fleet dashboard team is the one to aim for.",
  },
  {
    name: "Northwind Labs",
    domain: "northwind-labs.example",
    industry: "Developer tools",
    hq: "Berlin, Germany",
    size: "50 to 200 people",
    summary: "Makes a data notebook that analysts and engineers work in together.",
  },
  {
    name: "Lumen Health",
    domain: "lumen-health.example",
    industry: "Health care",
    hq: "Remote, United States",
    size: "500 to 1,000 people",
    summary: "Runs virtual primary care clinics and the patient app behind them.",
  },
  {
    name: "Brightwater Games",
    domain: "brightwater-games.example",
    industry: "Games",
    hq: "Montreal, Canada",
    size: "50 to 200 people",
    summary: "Makes co-op games for consoles and phones, with a live team behind each one.",
    notesMd: "Portfolio review is in person. Bring the prototype on a device.",
  },
  {
    name: "Kestrel Freight",
    domain: "kestrel-freight.example",
    industry: "Logistics",
    hq: "Chicago, United States",
    size: "1,000 to 5,000 people",
    summary: "Books and tracks truck freight for mid-size shippers.",
  },
  {
    name: "Tidepool Bank",
    domain: "tidepool-bank.example",
    industry: "Financial services",
    hq: "Toronto, Canada",
    size: "200 to 500 people",
    summary: "A phone-first bank for freelancers and small businesses.",
  },
  {
    name: "Fernhill Learning",
    domain: "fernhill-learning.example",
    industry: "Education",
    hq: "London, United Kingdom",
    size: "10 to 50 people",
    summary: "Reading practice software for primary schools.",
  },
  {
    name: "Quartzline Energy",
    domain: "quartzline-energy.example",
    industry: "Energy",
    hq: "Denver, United States",
    size: null,
    summary: null,
  },
];

export type DemoPerson = { name: string; role: PersonRole; title?: string; notesMd?: string };
export type DemoCall = { stage: StageKind; inDays: number; format: StageFormat };
/** `forStage` hangs a prep document on that stage of the job. */
export type DemoDocument = { kind: ArtifactKind; title: string; bodyMd: string; sent?: boolean; forStage?: StageKind };

/**
 * A message filed on a job. `byClaude` files it as the bridge would, with a
 * made-up mail id; `person` is matched to the job's people by name.
 */
export type DemoMessage = {
  direction: MessageDirection;
  channel: MessageChannel;
  person: string;
  subject?: string;
  bodyMd: string;
  hoursAgo: number;
  byClaude?: boolean;
};

/** A job the six-job seed does not create. Days count back from the moment of seeding. */
export type DemoJob = {
  companyName: string;
  roleTitle: string;
  location: string;
  workMode: WorkMode;
  comp?: { min: number; max: number; currency: string };
  createdDaysAgo: number;
  /** Where it stands; `saved` jobs were never applied to. */
  stage: StageKind;
  appliedDaysAgo?: number;
  closed?: { reason: ClosedReason; daysAgo: number };
  call?: DemoCall;
  people?: DemoPerson[];
  notes?: string[];
  documents?: DemoDocument[];
  messages?: DemoMessage[];
};

/** Extras hung on a job the six-job seed already created, found by company and role. */
export type DemoJobExtras = Pick<DemoJob, "companyName" | "roleTitle" | "call" | "people" | "notes" | "documents" | "messages">;

const CV_BODY = [
  "# Product designer",
  "",
  "Fictional CV for the demo. Nine years in product design, the last four leading work on operational tools.",
  "",
  "## Experience",
  "",
  "- **Lead designer, dispatch tools.** Rebuilt the scheduling board used by 300 dispatchers; planning time per shift fell from 50 to 20 minutes.",
  "- **Senior designer, onboarding.** Cut sign-up from nine steps to four; completion rose from 61% to 78%.",
  "- **Designer, design system.** Shipped 40 components with tokens and docs, adopted by five product teams.",
  "",
  "## Skills",
  "",
  "Research, interaction design, prototyping, design systems, writing.",
].join("\n");

function coverLetter(company: string, role: string, why: string, proof: string): string {
  return [
    `# Cover letter: ${role}, ${company}`,
    "",
    "Hello,",
    "",
    `I am applying for the ${role} role. ${why}`,
    "",
    proof,
    "",
    "I would be glad to walk through the work behind those numbers in a first call.",
    "",
    "Thank you for reading.",
    "",
    "*Fictional letter, written for the demo.*",
  ].join("\n");
}

export const DEMO_JOB_EXTRAS: DemoJobExtras[] = [
  {
    companyName: "Acme Robotics",
    roleTitle: "Staff Product Designer",
    people: [
      { name: "Sam Reyes", role: "recruiter", title: "Technical Recruiter" },
      { name: "Imani Brooks", role: "referrer", title: "Senior Product Designer", notesMd: "Worked together on a design system. Offered to refer." },
    ],
    notes: ["Applied through the referral link. Recruiter said to expect a reply within a week."],
    messages: [
      {
        direction: "out",
        channel: "linkedin",
        person: "Sam Reyes",
        bodyMd:
          "Hi Sam, Imani Brooks referred me for the Staff Product Designer role and I applied through her link this week. Happy to share more on the fleet tools work if it helps.",
        hoursAgo: 96,
      },
      {
        direction: "in",
        channel: "linkedin",
        person: "Sam Reyes",
        bodyMd:
          "Thanks for reaching out. I have your application and passed it to the hiring manager today. You should hear from me by the end of next week either way.",
        hoursAgo: 70,
      },
    ],
    documents: [
      {
        kind: "cover_letter",
        title: "Cover letter",
        sent: true,
        bodyMd: coverLetter(
          "Acme Robotics",
          "Staff Product Designer",
          "Your fleet dashboard is the kind of tool I have spent four years on: dense, live, and used all shift by people who cannot afford a wrong reading.",
          "At my last company I rebuilt the scheduling board 300 dispatchers work in. Planning time per shift fell from 50 to 20 minutes, and support tickets about the board dropped by half in the first quarter.",
        ),
      },
      { kind: "cv", title: "CV, operations tools", sent: true, bodyMd: CV_BODY },
    ],
  },
  {
    companyName: "Northwind Labs",
    roleTitle: "Product Designer",
    call: { stage: "recruiter_screen", inDays: 1, format: "phone" },
    people: [{ name: "Mara Lindqvist", role: "recruiter", title: "Talent Partner" }],
  },
  {
    companyName: "Northwind Labs",
    roleTitle: "Design Lead",
    documents: [
      {
        kind: "cover_letter",
        title: "Cover letter",
        sent: true,
        bodyMd: coverLetter(
          "Northwind Labs",
          "Design Lead",
          "I use notebooks every week and I have opinions about where shared ones break down, mostly at the moment a second person opens the file.",
          "I led a team of four on a reporting product where analysts and engineers edited the same documents. We added review and comments in two releases, and weekly shared documents went from 900 to 2,600.",
        ),
      },
      {
        kind: "question_bank",
        forStage: "hiring_manager",
        title: "Questions for the hiring manager call",
        bodyMd: [
          "# Questions for the hiring manager call",
          "",
          "## They may ask",
          "",
          "1. Tell me about a time you led designers through a disagreement with engineering.",
          "2. How do you decide what a team of four does not work on?",
          "3. Walk me through a project where research changed the plan.",
          "",
          "## I want to ask",
          "",
          "1. What does the first 90 days look like for this role?",
          "2. Who decides the roadmap for the notebook, and how does design take part?",
          "3. How is the team split between new features and fixing what is there?",
        ].join("\n"),
      },
      {
        kind: "call_card",
        forStage: "hiring_manager",
        title: "Call card: hiring manager",
        bodyMd: [
          "# Call card: hiring manager",
          "",
          "- **Who:** Tomas Okafor, Head of Design",
          "- **Format:** video, 45 minutes",
          "- **Open with:** the shared documents story, 900 to 2,600 a week",
          "- **Have ready:** the review flow prototype and one research clip",
          "- **Ask before the end:** what happens after this call, and when",
        ].join("\n"),
      },
    ],
  },
  {
    companyName: "Lumen Health",
    roleTitle: "Product Design Manager",
    call: { stage: "portfolio_case", inDays: 6, format: "video" },
    documents: [
      {
        kind: "cover_letter",
        title: "Cover letter, draft",
        bodyMd: coverLetter(
          "Lumen Health",
          "Product Design Manager",
          "I have managed designers for three years and I would like to do it somewhere the product is used by patients on a bad day.",
          "My team's onboarding work took sign-up from nine steps to four, and completion rose from 61% to 78%. Two designers on that team were promoted in the same year.",
        ),
      },
    ],
  },
];

export const DEMO_JOBS: DemoJob[] = [
  {
    companyName: "Brightwater Games",
    roleTitle: "Senior UX Designer",
    location: "Montreal, Canada",
    workMode: "hybrid",
    comp: { min: 120000, max: 145000, currency: "CAD" },
    createdDaysAgo: 24,
    appliedDaysAgo: 22,
    stage: "panel_final",
    call: { stage: "panel_final", inDays: 8, format: "onsite" },
    people: [
      { name: "Odile Marchetti", role: "hiring_manager", title: "Design Director" },
      { name: "Jules Tremblay", role: "interviewer", title: "Art Director", notesMd: "Cares about how menus feel on a controller." },
    ],
    notes: ["Portfolio review went well. Panel is on site, three people, about two hours."],
    documents: [
      {
        kind: "cover_letter",
        title: "Cover letter",
        sent: true,
        bodyMd: coverLetter(
          "Brightwater Games",
          "Senior UX Designer",
          "I have played your last two games with my family, and the menus are the part I keep wanting to work on.",
          "I have not shipped a game. I have shipped tools people use for eight hours a day with a keyboard and no patience, and I rebuilt one so a full shift plan takes 20 minutes where it took 50.",
        ),
      },
    ],
  },
  {
    companyName: "Brightwater Games",
    roleTitle: "UI Designer, Live Ops",
    location: "Montreal, Canada",
    workMode: "hybrid",
    createdDaysAgo: 2,
    stage: "saved",
  },
  {
    companyName: "Kestrel Freight",
    roleTitle: "Lead Product Designer",
    location: "Chicago, United States",
    workMode: "remote",
    comp: { min: 170000, max: 190000, currency: "USD" },
    createdDaysAgo: 40,
    appliedDaysAgo: 38,
    stage: "offer",
    people: [
      { name: "Renee Castillo", role: "hiring_manager", title: "VP of Design" },
      { name: "Dana Whitlock", role: "recruiter", title: "Senior Recruiter" },
    ],
    notes: ["Offer arrived by email. They asked for an answer by the end of next week.", "Ask about the equity refresh before answering."],
    messages: [
      {
        direction: "in",
        channel: "phone",
        person: "Renee Castillo",
        bodyMd:
          "Renee called before the offer went out. The team is four designers and a researcher, split across dispatch and the carrier app.\n\nShe wants the new lead to set up a weekly design review in the first month.",
        hoursAgo: 150,
      },
      {
        direction: "in",
        channel: "email",
        person: "Dana Whitlock",
        subject: "Offer: Lead Product Designer",
        bodyMd:
          "Hi,\n\nThe written offer for Lead Product Designer is attached. The base and the start date match what Renee described on the call.\n\nWe would like an answer by Friday of next week. Let me know if you want to talk through any part of it.\n\nDana",
        hoursAgo: 72,
        byClaude: true,
      },
      {
        direction: "out",
        channel: "email",
        person: "Dana Whitlock",
        subject: "Re: Offer: Lead Product Designer",
        bodyMd:
          "Thanks Dana. One question before I answer: how does the equity refresh work after the first year, and is it reviewed with the yearly salary review?",
        hoursAgo: 50,
      },
      {
        direction: "in",
        channel: "email",
        person: "Dana Whitlock",
        subject: "Re: Offer: Lead Product Designer",
        bodyMd:
          "Good question. Refreshes are reviewed every year with salary, and Renee can walk you through last year's numbers. Would Wednesday at 2 PM work for a short call?",
        hoursAgo: 26,
        byClaude: true,
      },
    ],
    documents: [{ kind: "cv", title: "CV, operations tools", sent: true, bodyMd: CV_BODY }],
  },
  {
    companyName: "Kestrel Freight",
    roleTitle: "Product Designer, Carrier App",
    location: "Chicago, United States",
    workMode: "onsite",
    createdDaysAgo: 35,
    appliedDaysAgo: 34,
    stage: "recruiter_screen",
    closed: { reason: "withdrawn", daysAgo: 27 },
    notes: ["Withdrew after the screen: the role is five days on site."],
  },
  {
    companyName: "Tidepool Bank",
    roleTitle: "Senior Product Designer, Onboarding",
    location: "Toronto, Canada",
    workMode: "hybrid",
    createdDaysAgo: 13,
    appliedDaysAgo: 12,
    stage: "applied",
    documents: [
      {
        kind: "cover_letter",
        title: "Cover letter",
        sent: true,
        bodyMd: coverLetter(
          "Tidepool Bank",
          "Senior Product Designer, Onboarding",
          "Opening a business account is where most banks lose freelancers, and it is the flow I know best.",
          "I cut a sign-up flow from nine steps to four. Completion rose from 61% to 78%, and identity checks that needed a human fell by a third.",
        ),
      },
    ],
  },
  {
    companyName: "Tidepool Bank",
    roleTitle: "Design Manager",
    location: "Toronto, Canada",
    workMode: "hybrid",
    createdDaysAgo: 52,
    appliedDaysAgo: 50,
    stage: "applied",
    closed: { reason: "ghosted", daysAgo: 20 },
  },
  {
    companyName: "Fernhill Learning",
    roleTitle: "Product Designer",
    location: "London, United Kingdom",
    workMode: "remote",
    createdDaysAgo: 9,
    appliedDaysAgo: 8,
    stage: "recruiter_screen",
    people: [{ name: "Callum Hayes", role: "recruiter", title: "Operations Lead" }],
    notes: ["Small team: the designer also runs research in schools once a term."],
  },
  {
    companyName: "Quartzline Energy",
    roleTitle: "Staff Designer, Grid Tools",
    location: "Denver, United States",
    workMode: "remote",
    createdDaysAgo: 1,
    stage: "saved",
  },
];

export type DemoResearch = { companyName: string; title: string; bodyMd: string };

function research(company: string, product: string, team: string, angle: string): string {
  return [
    `# ${company}: company research`,
    "",
    "*Fictional research, written for the demo.*",
    "",
    "## Product",
    "",
    product,
    "",
    "## Design team",
    "",
    team,
    "",
    "## My angle",
    "",
    angle,
  ].join("\n");
}

export const DEMO_RESEARCH: DemoResearch[] = [
  {
    companyName: "Acme Robotics",
    title: "Company research",
    bodyMd: research(
      "Acme Robotics",
      "Picking robots sold with a fleet dashboard. The dashboard is what floor managers look at all shift, and reviews say it is hard to read at a distance.",
      "About twelve designers in three groups: fleet, floor tools and the design system.",
      "Dense, live operational screens. Lead with the dispatch board and the 50 to 20 minute number.",
    ),
  },
  {
    companyName: "Northwind Labs",
    title: "Company research",
    bodyMd: research(
      "Northwind Labs",
      "A data notebook with live collaboration. Free for individuals, paid per seat for teams.",
      "Six designers and a researcher. The lead role is new; the head of design has been covering it.",
      "Shared documents and review. Lead with the growth from 900 to 2,600 shared documents a week.",
    ),
  },
  {
    companyName: "Brightwater Games",
    title: "Company research",
    bodyMd: research(
      "Brightwater Games",
      "Two co-op games on consoles and phones. Both get a content update every six weeks.",
      "Eight people across UX, UI and art direction, all in the Montreal studio three days a week.",
      "No shipped game, so show speed and craft on a controller: bring the prototype on a device.",
    ),
  },
];

export type DemoFeedRole = {
  roleTitle: string;
  location: string;
  workMode: WorkMode;
  state: "new" | "seen";
  seenHoursAgo: number;
  fit: { score: number; summary: string; pros: string[]; cons: string[] } | null;
  postingMd: string;
};

/** The two companies a demo copy tracks, with the open roles their Feed shows. */
export const DEMO_FEED: { companyName: string; roles: DemoFeedRole[] }[] = [
  {
    companyName: "Acme Robotics",
    roles: [
      {
        roleTitle: "Lead Product Designer, Fleet",
        location: "Remote",
        workMode: "remote",
        state: "new",
        seenHoursAgo: 20,
        fit: {
          score: 84,
          summary: "Strong match: live operational dashboards are the core of the role and of the resume.",
          pros: ["Dense, live tools for shift workers", "Leads a small team"],
          cons: ["No robotics background"],
        },
        postingMd: "Lead design for the fleet dashboard used on warehouse floors. You will work with two designers and a researcher. Fictional posting.",
      },
      {
        roleTitle: "Product Designer, Floor Tools",
        location: "Boston, United States",
        workMode: "hybrid",
        state: "seen",
        seenHoursAgo: 120,
        fit: {
          score: 62,
          summary: "Partial match: the work fits, the level is below the last two roles.",
          pros: ["Handheld tools for floor staff"],
          cons: ["Mid-level role", "Three days a week in Boston"],
        },
        postingMd: "Design the handheld tools pickers and floor leads carry. Fictional posting.",
      },
      {
        roleTitle: "Design Systems Designer",
        location: "Remote",
        workMode: "remote",
        state: "new",
        seenHoursAgo: 5,
        fit: null,
        postingMd: "Own the component library shared by the fleet and floor teams. Fictional posting.",
      },
    ],
  },
  {
    companyName: "Northwind Labs",
    roles: [
      {
        roleTitle: "Senior Product Designer, Collaboration",
        location: "Berlin, Germany",
        workMode: "hybrid",
        state: "new",
        seenHoursAgo: 30,
        fit: {
          score: 78,
          summary: "Good match: shared documents and review are work already done once.",
          pros: ["Comments and review flows", "Works with analysts and engineers"],
          cons: ["Hybrid in Berlin"],
        },
        postingMd: "Design how people work in the same notebook at once: comments, review, history. Fictional posting.",
      },
      {
        roleTitle: "Product Designer, Growth",
        location: "Remote, Europe",
        workMode: "remote",
        state: "seen",
        seenHoursAgo: 96,
        fit: {
          score: 55,
          summary: "Partial match: onboarding experience fits, pricing pages do not.",
          pros: ["Sign-up and first-run flows"],
          cons: ["Marketing pages are half the role"],
        },
        postingMd: "Own sign-up, the first notebook and the upgrade path. Fictional posting.",
      },
    ],
  },
];
