// The fictional content a demo copy gets on top of the six seed jobs: company
// details, eight more jobs, people, documents, messages and Feed roles. Every company,
// person and posting here is invented, and every address ends in `.example`,
// a reserved name that can never resolve.
import type { ArtifactKind } from "@/lib/artifacts/kinds";
import type { ClosedReason, OpportunitySource, PersonRole, StageFormat, WorkMode } from "@/lib/pipeline/values";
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
  /** A saved review summary, shown on the company's Reviews tab. Invented, like everything here. */
  review?: { summaryMd: string; rating: number; source: string; checkedDaysAgo: number };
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
    review: {
      summaryMd:
        "**What people like:** designers sit with the warehouse teams for a week when they join, and research trips to customer sites are normal.\n\n**What they warn about:** the fleet software ships on the robots' release train, so design changes can wait a quarter. Two people said the Rotterdam office gets less say in roadmap calls.\n\n**Pay and growth:** pay is fair for Boston, and there is a staff track for designers who do not want to manage.",
      rating: 4.1,
      source: "Three former designers and a product manager, in coffee chats",
      checkedDaysAgo: 12,
    },
  },
  {
    name: "Northwind Labs",
    domain: "northwind-labs.example",
    industry: "Developer tools",
    hq: "Berlin, Germany",
    size: "50 to 200 people",
    summary: "Makes a data notebook that analysts and engineers work in together.",
    notesMd: "Mara said the team ships every two weeks and reviews designs in the notebook itself. Ask how the lead role splits time between hiring and hands-on work.",
    review: {
      summaryMd:
        "**What people like:** a small team that ships every two weeks, and engineers who care about the details of the editor.\n\n**What they warn about:** the lead role has been open twice in two years, and the last two leads spent most of their time hiring. Research has no budget of its own.\n\n**Pay and growth:** equity is a large part of the offer; base pay is below the Berlin median.",
      rating: 3.6,
      source: "Two former designers and a current engineer",
      checkedDaysAgo: 5,
    },
  },
  {
    name: "Lumen Health",
    domain: "lumen-health.example",
    industry: "Health care",
    hq: "Remote, United States",
    size: "500 to 1,000 people",
    summary: "Runs virtual primary care clinics and the patient app behind them.",
    notesMd: "Priya's panel feedback: they liked the onboarding case, wanted more on accessibility. Worth a second try when a manager role opens on the patient app.",
    review: {
      summaryMd:
        "**What people like:** the patient app team runs research with patients every sprint, and accessibility reviews are part of every release.\n\n**What they warn about:** clinical and legal review slow big changes down, and the clinician tools team has had three managers in a year.\n\n**Pay and growth:** pay bands are published inside the company, and remote work is the default.",
      rating: 4.3,
      source: "A former design manager and two people on the patient app team",
      checkedDaysAgo: 20,
    },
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

// Say it out loud on the Quartzline job: a speaking sheet and a short bank of
// screen answers with Say lines and long versions. Fictional, like the rest.
export const DEMO_SPEAK_WORDS = [
  "- analytics | an-a-LYT-ics",
  "- hierarchy | HI-er-ar-chy | Four beats, not three.",
  "- iterate | IT-er-ate",
  "- stakeholder | STAKE-hold-er | The second half is quick and light.",
  "- facilitate | fa-CIL-i-tate",
  "- prototype | PRO-to-type",
  "- comparable | COM-pa-ra-ble | Stress the start, not the middle.",
  "- determine | de-TER-mine | The end rhymes with \u201cin\u201d, not with \u201cmine\u201d.",
  "- component | com-PO-nent",
  "- colleague | COL-league | Two beats.",
  "- consistent | con-SIS-tent",
  "- priority | pri-OR-i-ty",
  "- infrastructure | IN-fra-struc-ture",
  "- suite | SUITE | Sounds like \u201csweet\u201d.",
];

const SPEAKING_SHEET = [
  "# Speaking sheet",
  "",
  "*Fictional, written for the demo.*",
  "",
  "## Words",
  "",
  ...DEMO_SPEAK_WORDS,
  "",
  "## Phrases",
  "",
  "### Start an answer",
  "",
  "- The short version is this.",
  "- Let me start with the problem we had.",
  "- There are two parts to that.",
  "- The best example is from last spring.",
  "- I can give you a concrete case.",
  "",
  "### Bridge",
  "",
  "- That led to the next question.",
  "- Here is where it got harder.",
  "- So we changed the plan.",
  "- What we learned from that was simple.",
  "",
  "### Finish a claim",
  "",
  "- The result was fewer support calls.",
  "- That is the part I am proudest of.",
  "- In one sentence, we made it easier to read.",
  "- And that is why I would do it the same way again.",
  "",
  "### Rescue",
  "",
  "- Let me say that more simply.",
  "- I lost the thread; let me go back one step.",
  "- I am not sure, and here is how I would find out.",
  "- Can I take a moment to think about that?",
  "- Let me answer the question you asked.",
  "",
  "## Fixes",
  "",
  "- We have made the research last month. -> We did the research last month.",
  "- I am working on this team since 2023. -> I have worked on this team since 2023.",
  "- It depends of the deadline. -> It depends on the deadline.",
  "- We discussed about the layout. -> We discussed the layout.",
  "- I explained them the plan. -> I explained the plan to them.",
  "- The users was confused. -> The users were confused.",
  "- I am agree with that. -> I agree with that.",
  "- We have done it yesterday. -> We did it yesterday.",
  "- Um, so, basically, the idea was -> The idea was",
].join("\n");

const SCREEN_ANSWERS = [
  "# Screen answers",
  "",
  "*Fictional, written for the demo.*",
  "",
  '### 1. "Tell me about yourself"',
  "",
  "**Say:** I design tools for people who watch live systems all day. For the last four years that has been dispatch and monitoring screens.",
  "",
  "**Long version:** I design tools for people who watch live systems all day. For the last four years that has been dispatch and monitoring screens for a logistics company. I led a team of three designers and ran research with operators on night shifts. The work I am proudest of is a status board that cut the time to spot a stalled route from about ten minutes to under two. I am looking for a team where the screens matter that much, and grid tools are exactly that.",
  "",
  '### 2. "Why Quartzline?"',
  "",
  "**Say:** Grid operators read your screens under pressure. That is the kind of design problem I want to spend the next few years on.",
  "",
  "**Long version:** Grid operators read your screens under pressure, often during a storm, with a phone in one hand. That is the kind of design problem I want to spend the next few years on. I read the case study on your outage map and the part that stayed with me was the decision to show fewer alerts, not more. I would like to work on tools where that kind of decision is the job.",
  "",
  '### 3. "Tell me about a disagreement with engineering"',
  "",
  "**Say:** We disagreed about real-time updates on the status board. We tested both versions with four operators and shipped the calmer one.",
  "",
  "**Long version:** We disagreed about real-time updates on the status board. The engineers wanted every change on screen the moment it happened. I thought the constant movement would hide the one change that mattered. Instead of arguing, we built both versions in a week and tested them with four operators. The calmer version, which grouped changes every thirty seconds, let them find a stalled route twice as fast. We shipped that one, and the engineer who disagreed with me presented the results.",
  "",
].join("\n");

/**
 * Confidence marks on the Northwind hiring manager questions, so the Me page has
 * a weak section to show: two sections with a shaky mark, one with a solid one.
 * Questions are found by section and number inside the job's question bank.
 */
export const DEMO_PREP_MARKS: {
  companyName: string;
  roleTitle: string;
  marks: { section: string; number: number; level: "shaky" | "okay" | "solid" }[];
} = {
  companyName: "Northwind Labs",
  roleTitle: "Design Lead",
  marks: [
    { section: "They may ask", number: 1, level: "shaky" },
    { section: "They may ask", number: 2, level: "shaky" },
    { section: "They may ask", number: 3, level: "okay" },
    { section: "I want to ask", number: 1, level: "shaky" },
    { section: "I want to ask", number: 2, level: "solid" },
  ],
};

export const DEMO_SPEAK_CHECKS = {
  word: ["hierarchy", "stakeholder", "prototype", "component", "priority"],
  phrase: [
    "The short version is this.",
    "There are two parts to that.",
    "So we changed the plan.",
    "The result was fewer support calls.",
    "Let me say that more simply.",
    "Let me answer the question you asked.",
    "That led to the next question.",
  ],
  fix: ["We did the research last month.", "It depends on the deadline."],
} as const;

/** A job the six-job seed does not create. Days count back from the moment of seeding. */
export type DemoJob = {
  companyName: string;
  roleTitle: string;
  location: string;
  workMode: WorkMode;
  comp?: { min: number; max: number; currency: string };
  createdDaysAgo: number;
  /** How the job got into the list; left out means added by hand. Reports splits its stages by this. */
  source?: OpportunitySource;
  /** Where it stands; `saved` jobs were never applied to. */
  stage: StageKind;
  appliedDaysAgo?: number;
  closed?: { reason: ClosedReason; daysAgo: number };
  call?: DemoCall;
  people?: DemoPerson[];
  notes?: string[];
  documents?: DemoDocument[];
  messages?: DemoMessage[];
  /** The posting text, which the Me page counts skills in. */
  postingMd?: string;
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
          "### 1. Tell me about a time you led designers through a disagreement with engineering.",
          "",
          "### 2. How do you decide what a team of four does not work on?",
          "",
          "### 3. Walk me through a project where research changed the plan.",
          "",
          "## I want to ask",
          "",
          "### 1. What does the first 90 days look like for this role?",
          "",
          "### 2. Who decides the roadmap for the notebook, and how does design take part?",
          "",
          "### 3. How is the team split between new features and fixing what is there?",
          "",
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
    people: [{ name: "Dana Okafor", role: "hiring_manager", title: "Director of Product Design", notesMd: "Runs the portfolio review. Cares about research with patients." }],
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
    source: "feed",
    postingMd: "Design menus, onboarding and settings for our live games. You will prototype in Figma, run usability testing with players every sprint and hand off to engineers with clear notes. Experience with design systems and accessibility on a controller is a plus. Fictional posting.",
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
    source: "feed",
    location: "Montreal, Canada",
    workMode: "hybrid",
    createdDaysAgo: 2,
    stage: "saved",
  },
  {
    companyName: "Kestrel Freight",
    roleTitle: "Lead Product Designer",
    source: "url",
    postingMd: "Lead a team of four designers on tools for dispatchers. You will run workshop facilitation sessions with operations, keep the design system healthy and report progress in short stakeholder updates. Fictional posting.",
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
    source: "url",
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
    source: "text",
    postingMd: "Own the first ten minutes of a new customer's experience. Interaction design, prototyping and usability testing are the daily work, with accessibility checks before every release. Fictional posting.",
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
    source: "text",
    postingMd: "Design lessons and progress screens for learners aged 8 to 14. You will prototype in Figma, run user interviews with families and work from the design system. Fictional posting.",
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
    source: "feed",
    location: "Denver, United States",
    workMode: "remote",
    createdDaysAgo: 1,
    stage: "saved",
    documents: [
      { kind: "speaking_sheet", title: "Speaking sheet", bodyMd: SPEAKING_SHEET },
      { kind: "question_bank", title: "Screen answers", bodyMd: SCREEN_ANSWERS },
    ],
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
    companyName: "Lumen Health",
    title: "Company research",
    bodyMd: research(
      "Lumen Health",
      "Virtual primary care: video visits, prescriptions and a patient app for booking and messages. Paid by employers, so the buyer is HR and the user is a patient.",
      "About fifteen designers across the patient app, clinician tools and the design system, with two researchers who run sessions with patients every month.",
      "Accessibility and plain language for people who are unwell. Lead with the onboarding numbers, 61% to 78% completion.",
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

// Two feed roles carry a full posting so the Feed panel can be seen with every section. One uses
// markdown headings, the other bold lines, the two ways ATS editors write them. Invented text.
const FLEET_POSTING = [
  "Acme Robotics builds picking robots and the fleet software that warehouses use to run them. The fleet dashboard is the screen a shift lead keeps open all day: where every robot is, what it is doing and what needs a person.",
  "## What you'll do",
  [
    "- Lead design for the fleet dashboard, from the live map to alerts and shift reports",
    "- Run a team of two product designers and work closely with one researcher",
    "- Spend time on warehouse floors with shift leads and pickers, at least one site visit a quarter",
    "- Turn what you see on site into clear problems the team can prioritise with product and engineering",
    "- Prototype dense, real-time screens and test them with the people who use them on a shift",
    "- Keep the dashboard consistent with the component library shared by the fleet and floor teams",
    "- Present work to engineering, product and the operations leads at our customers",
  ].join("\n"),
  "## What we're looking for",
  [
    "- 7+ years designing software products, with at least 2 leading other designers",
    "- A portfolio with dense, operational tools: dashboards, monitoring, dispatch or similar",
    "- Comfort with live data, error states and screens that stay open for hours",
    "- Research you ran yourself, in the field or remotely",
    "- Clear writing: specs, decisions and notes engineers can build from",
  ].join("\n"),
  "## Nice to have",
  ["- Experience with robotics, logistics or industrial software", "- Work on a design system used by more than one team"].join("\n"),
  "## Benefits",
  [
    "- Remote first, with a travel budget for site visits and two team weeks a year",
    "- Health, dental and vision cover",
    "- Equity for every employee",
    "- 25 days of paid time off, plus public holidays",
    "- A yearly learning budget",
  ].join("\n"),
  "## Our hiring process",
  "A call with the recruiter, a portfolio review with the design lead, a working session with the team and a final chat with the head of product. Fictional posting.",
].join("\n\n");

const PATIENT_APP_POSTING = [
  "**About Lumen Health**",
  "Lumen Health runs virtual primary care clinics across the United States. Patients book, join and follow up on a video visit in the Lumen app.",
  "**The role**",
  [
    "- Own the booking, waiting room and follow-up flows in the patient app",
    "- Work with a product manager, a researcher and six engineers on one team",
    "- Run usability tests with patients every month, including older adults and people using screen readers",
    "- Design for iOS, Android and the web from one set of patterns",
    "- Write the copy for your flows with the content designer",
  ].join("\n"),
  "**About you:**",
  [
    "- 5+ years as a product designer on a consumer app",
    "- Strong interaction design and prototyping",
    "- You check accessibility while you design, from the first sketch",
    "- Comfortable presenting to clinicians and to leadership",
  ].join("\n"),
  "**What we offer**",
  ["- Remote in the United States", "- Health cover from day one", "- Paid parental leave", "- A home office budget"].join("\n"),
  "Fictional posting.",
].join("\n\n");

export type DemoFeedRole = {
  roleTitle: string;
  location: string;
  workMode: WorkMode;
  state: "new" | "seen";
  seenHoursAgo: number;
  fit: { score: number; summary: string; pros: string[]; cons: string[] } | null;
  postingMd: string;
};

/** The companies a demo copy tracks, with the open roles their Feed shows. */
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
        postingMd: FLEET_POSTING,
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
  {
    companyName: "Lumen Health",
    roles: [
      {
        roleTitle: "Senior Product Designer, Patient App",
        location: "Remote, United States",
        workMode: "remote",
        state: "new",
        seenHoursAgo: 14,
        fit: {
          score: 81,
          summary: "Strong match: onboarding and booking flows are the heart of the role.",
          pros: ["Sign-up and booking flows", "Works with researchers each month"],
          cons: ["No health care background"],
        },
        postingMd: PATIENT_APP_POSTING,
      },
      {
        roleTitle: "Product Designer, Clinician Tools",
        location: "Remote, United States",
        workMode: "remote",
        state: "seen",
        seenHoursAgo: 70,
        fit: {
          score: 58,
          summary: "Partial match: dense tools fit, the clinical workflow is new.",
          pros: ["Dense screens used all day"],
          cons: ["Mid-level role", "Clinical charting is new ground"],
        },
        postingMd: "Design the charting and visit tools clinicians use between calls. Fictional posting.",
      },
    ],
  },
];
