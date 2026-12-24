// What each demo job's Overview tab shows: the posting, the pay and a saved fit
// score. Invented, like the rest of the demo. A demo server usually runs without
// AI, so the scores are written here, against the resume in me-resume.ts, and no
// model is called.
import type { StoredFit } from "@/lib/fit/stored";

export type DemoOverview = {
  companyName: string;
  roleTitle: string;
  postingMd: string;
  comp: { min: number; max: number; currency: string };
  fit: Pick<StoredFit, "score" | "summary" | "pros" | "cons">;
};

function posting(intro: string, work: string[], looking: string[], offer: string[]): string {
  const list = (items: string[]) => items.map((item) => `- ${item}`).join("\n");
  return [
    intro,
    "## What you'll do",
    list(work),
    "## What we're looking for",
    list(looking),
    "## What we offer",
    list(offer),
    "Fictional posting.",
  ].join("\n\n");
}

/** One entry per demo job, found by company and role. */
export const DEMO_OVERVIEWS: DemoOverview[] = [
  {
    companyName: "Acme Robotics",
    roleTitle: "Senior Product Designer",
    postingMd: posting(
      "Acme Robotics builds picking robots and the fleet software warehouses use to run them. You will design the setup tools a site team uses in its first month with our robots.",
      [
        "Design site setup, from the floor map to the first robot shift",
        "Run user interviews and usability testing with site leads",
        "Prototype in Figma and hand off to two engineering teams",
      ],
      ["5+ years in product design", "Interaction design for complex, multi-step tasks", "Experience working from a shared design system"],
      ["Remote first, with two team weeks a year", "Health, dental and vision cover", "Equity for every employee"],
    ),
    comp: { min: 135000, max: 160000, currency: "USD" },
    fit: {
      score: 79,
      summary: "Good match: multi-step setup flows and research on site are close to the clinic calendar work.",
      pros: ["Scheduling tools for people at work", "Runs own interviews and usability tests"],
      cons: ["No robotics or warehouse background"],
    },
  },
  {
    companyName: "Acme Robotics",
    roleTitle: "Staff Product Designer",
    postingMd: posting(
      "The fleet dashboard is the screen a shift lead keeps open all day: where every robot is, what it is doing and what needs a person. You will set its direction across three teams.",
      [
        "Lead design for the live map, alerts and shift reports",
        "Spend time on warehouse floors with shift leads, at least once a quarter",
        "Keep the fleet and floor teams on one component library",
        "Run design critique across the three teams",
      ],
      ["8+ years in product design, some of it on operational tools", "Design systems used by more than one team", "Clear writing that engineers can build from"],
      ["Remote first, with a travel budget for site visits", "Health, dental and vision cover", "A staff track for designers who do not manage"],
    ),
    comp: { min: 150000, max: 185000, currency: "USD" },
    fit: {
      score: 83,
      summary: "Strong match: one component library across teams and tools people keep open all day.",
      pros: ["Moved three teams onto one library", "Clinic calendar is a live, all-day tool", "Sets up design reviews"],
      cons: ["First staff-level title"],
    },
  },
  {
    companyName: "Northwind Labs",
    roleTitle: "Product Designer",
    postingMd: posting(
      "Northwind Labs makes a data notebook that analysts and engineers work in together. You will own charts and tables, the parts of a notebook other people read.",
      [
        "Design how charts and tables are made, edited and shared",
        "Ship every two weeks with four engineers",
        "Test new ideas with analysts from ten customer teams",
      ],
      ["3+ years in product design", "Strong prototyping, in Figma or in code", "Curiosity about data work"],
      ["Hybrid in Berlin, two days in the office", "28 days of paid leave", "Equity"],
    ),
    comp: { min: 70000, max: 85000, currency: "EUR" },
    fit: {
      score: 66,
      summary: "Partial match: the craft fits, the level is a step down and the subject is new.",
      pros: ["Strong prototyping", "Used to short release cycles"],
      cons: ["Mid-level role", "No data tools in the resume"],
    },
  },
  {
    companyName: "Northwind Labs",
    roleTitle: "Design Lead",
    postingMd: posting(
      "We are looking for the first full-time lead of a six-person design team. The role is half hands-on work on shared notebooks and half hiring, coaching and planning.",
      [
        "Set the direction for shared notebooks: comments, review and history",
        "Coach six designers and hire two more in the first year",
        "Plan the roadmap with product and engineering",
        "Run a weekly design critique",
      ],
      ["8+ years in design, with time spent leading other designers", "A portfolio with collaborative or technical tools", "Workshop facilitation with mixed teams"],
      ["Hybrid in Berlin, or remote within Europe", "A large equity share", "A yearly learning budget"],
    ),
    comp: { min: 165000, max: 200000, currency: "USD" },
    fit: {
      score: 77,
      summary: "Good match: leads across teams and runs reviews, with less direct people management.",
      pros: ["Set up a weekly design review", "Leads work across four product teams"],
      cons: ["No direct reports so far", "Developer tools are new ground"],
    },
  },
  {
    companyName: "Lumen Health",
    roleTitle: "Product Design Manager",
    postingMd: posting(
      "Lumen Health runs virtual primary care clinics and the patient app behind them. You will manage the four designers who work on booking, visits and messages.",
      [
        "Manage and grow four product designers",
        "Own the quality of the patient app, accessibility included",
        "Plan user interviews with patients every sprint",
        "Work with clinical and legal reviewers early in a project",
      ],
      ["Experience leading designers, formally or as a project lead", "Work on a consumer or health product", "Accessibility as part of everyday design"],
      ["Remote in the United States and Europe", "Health cover from day one", "Paid parental leave"],
    ),
    comp: { min: 160000, max: 190000, currency: "USD" },
    fit: {
      score: 81,
      summary: "Strong match: patient booking is the current job, and accessibility is a listed skill.",
      pros: ["Leads a patient booking app today", "Interviews patients already", "Accessibility experience"],
      cons: ["First role with direct reports"],
    },
  },
  {
    companyName: "Lumen Health",
    roleTitle: "Principal Product Designer",
    postingMd: posting(
      "A senior role without direct reports, working across the patient app and the tools clinicians use between visits.",
      [
        "Join up the patient and clinician sides of a visit",
        "Lead the hardest projects from first interview to release",
        "Set the bar for accessibility across four teams",
      ],
      ["10+ years in product design", "Projects that crossed several teams", "Deep accessibility practice, screen readers included"],
      ["Remote in the United States and Europe", "Health cover from day one", "A home office budget"],
    ),
    comp: { min: 185000, max: 215000, currency: "USD" },
    fit: {
      score: 68,
      summary: "Partial match: the health care work fits, the level asks for more years and more accessibility depth.",
      pros: ["Works on both the patient and clinic side", "Leads across teams"],
      cons: ["Two levels above the current title", "Accessibility examples are thin"],
    },
  },
  {
    companyName: "Brightwater Games",
    roleTitle: "Senior UX Designer",
    postingMd: posting(
      "Brightwater makes co-op games for consoles and phones. You will design menus, onboarding and settings for our two live games.",
      [
        "Design menus, onboarding and settings for console and phone",
        "Prototype in Figma and test with players every sprint",
        "Hand off to engineers with clear notes",
      ],
      ["5+ years in UX or product design", "Usability testing you ran yourself", "Design systems and accessibility on a controller are a plus"],
      ["Hybrid in Montreal, three days in the studio", "Health and dental cover", "A free copy of every game we ship"],
    ),
    comp: { min: 120000, max: 145000, currency: "CAD" },
    fit: {
      score: 71,
      summary: "Good match: onboarding, settings and frequent testing fit; games are a new field.",
      pros: ["Monthly usability tests for four years", "Component library experience"],
      cons: ["No shipped game", "Three days a week in Montreal"],
    },
  },
  {
    companyName: "Brightwater Games",
    roleTitle: "UI Designer, Live Ops",
    postingMd: posting(
      "Every six weeks our games get new events, rewards and a shop update. You will design the screens for them.",
      [
        "Design event, reward and shop screens on a six-week cycle",
        "Keep the UI kit tidy as new pieces arrive",
        "Work with art direction on type, colour and motion",
      ],
      ["3+ years in UI or visual design", "Motion design basics", "A feel for games with live updates"],
      ["Hybrid in Montreal, three days in the studio", "Health and dental cover", "Summer Fridays"],
    ),
    comp: { min: 85000, max: 100000, currency: "CAD" },
    fit: {
      score: 47,
      summary: "Weak match: mostly visual production work, a level below the current role.",
      pros: ["Visual design in the first job"],
      cons: ["Little research in the role", "Pay is below the senior role at the same studio", "Motion design is missing"],
    },
  },
  {
    companyName: "Kestrel Freight",
    roleTitle: "Lead Product Designer",
    postingMd: posting(
      "Kestrel books and tracks truck freight for mid-size shippers. You will lead a team of four designers on the tools our dispatchers use all day.",
      [
        "Lead four designers across dispatch and the carrier app",
        "Run workshop facilitation sessions with operations",
        "Keep the design system healthy",
        "Report progress in short stakeholder updates",
      ],
      ["7+ years in product design, some of it leading others", "Dense tools for people at work", "Comfort presenting to operations leads"],
      ["Remote in North America and Europe", "A yearly bonus and an equity refresh", "Health, dental and vision cover"],
    ),
    comp: { min: 170000, max: 190000, currency: "USD" },
    fit: {
      score: 82,
      summary: "Strong match: scheduling tools, workshops and a shared design system are all in the resume.",
      pros: ["Clinic scheduling is close to dispatch", "Workshop facilitation", "Looks after a component library"],
      cons: ["No freight or logistics background"],
    },
  },
  {
    companyName: "Kestrel Freight",
    roleTitle: "Product Designer, Carrier App",
    postingMd: posting(
      "Drivers use the carrier app to find a load, get directions to the dock and send proof of delivery. You will design for one hand and a bright windscreen.",
      ["Design load search, check-in and delivery proof", "Ride along with drivers twice a quarter", "Test with drivers who use the app in Spanish and English"],
      ["4+ years in product design", "Native mobile work on iOS and Android", "Able to work on site in Chicago five days a week"],
      ["Health, dental and vision cover", "A yearly bonus", "Paid travel for ride-alongs"],
    ),
    comp: { min: 115000, max: 135000, currency: "USD" },
    fit: {
      score: 44,
      summary: "Weak match: the mobile work fits, five days on site in Chicago does not.",
      pros: ["Mobile banking app experience"],
      cons: ["Five days a week on site", "Mid-level role"],
    },
  },
  {
    companyName: "Tidepool Bank",
    roleTitle: "Senior Product Designer, Onboarding",
    postingMd: posting(
      "Tidepool is a phone-first bank for freelancers and small businesses. You will own the first ten minutes of a new customer's experience.",
      [
        "Own sign-up, identity checks and the first transfer",
        "Interaction design, prototyping and usability testing every week",
        "Check accessibility before every release",
        "Work with risk and support on the cases that go wrong",
      ],
      ["5+ years in product design", "Onboarding or sign-up flows with results you can show", "Experience in a regulated field"],
      ["Hybrid in Toronto, two days in the office", "Health and dental cover", "A matched pension plan"],
    ),
    comp: { min: 130000, max: 155000, currency: "CAD" },
    fit: {
      score: 88,
      summary: "Strong match: a banking app, weekly testing and regulated products are all in the resume.",
      pros: ["Four years at a bank", "Regular usability testing", "Used to regulated products"],
      cons: ["Hybrid in Toronto"],
    },
  },
  {
    companyName: "Tidepool Bank",
    roleTitle: "Design Manager",
    postingMd: posting(
      "You will manage the five designers behind cards, invoices and savings, and share the design practice with one other manager.",
      ["Manage five product designers", "Run hiring for design with the people team", "Agree quarterly plans with three product managers"],
      ["2+ years managing designers", "A background in product design", "Experience in financial services is a plus"],
      ["Hybrid in Toronto, two days in the office", "Health and dental cover", "A matched pension plan"],
    ),
    comp: { min: 150000, max: 175000, currency: "CAD" },
    fit: {
      score: 57,
      summary: "Partial match: knows banking, but the role asks for two years of managing people.",
      pros: ["Designed card controls at a bank"],
      cons: ["No people management yet", "Hybrid in Toronto"],
    },
  },
  {
    companyName: "Fernhill Learning",
    roleTitle: "Product Designer",
    postingMd: posting(
      "We make reading practice software for primary schools. You will be the second designer, working on lessons and on the progress screens teachers and families see.",
      [
        "Design lessons and progress screens for learners aged 8 to 14",
        "Run user interviews with families, and research in schools once a term",
        "Prototype in Figma and work from the design system",
      ],
      ["3+ years in product design", "User interviews you planned and ran", "Care for plain language"],
      ["Remote in the United Kingdom and Europe", "A four-day week in August", "A yearly learning budget"],
    ),
    comp: { min: 48000, max: 58000, currency: "GBP" },
    fit: {
      score: 73,
      summary: "Good match: a small team that needs research and design from one person.",
      pros: ["Runs research as well as design", "Remote within Europe"],
      cons: ["Mid-level pay", "No education background"],
    },
  },
  {
    companyName: "Quartzline Energy",
    roleTitle: "Staff Designer, Grid Tools",
    postingMd: posting(
      "Quartzline makes the software that keeps local power grids in balance. You will lead design for the control room screens our operators watch through the night.",
      [
        "Lead design for alarms, forecasts and the live grid view",
        "Sit with operators on day and night shifts",
        "Turn a pile of older screens into one design system",
        "Explain design decisions to engineers and regulators",
      ],
      ["8+ years in product design", "Dense, live screens where a wrong reading has a cost", "Design systems built from existing products"],
      ["Remote, with four trips to Denver a year", "Health, dental and vision cover", "Equity"],
    ),
    comp: { min: 155000, max: 180000, currency: "USD" },
    fit: {
      score: 75,
      summary: "Good match: design system work and shadowing people on shift both carry over.",
      pros: ["Moved teams onto one component library", "Sits in with front desk staff"],
      cons: ["First staff-level title", "No energy background"],
    },
  },
];

/** The Overview content for one demo job. Throws when a job has none, so a new job cannot ship half filled. */
export function demoOverview(companyName: string, roleTitle: string): DemoOverview {
  const overview = DEMO_OVERVIEWS.find((row) => row.companyName === companyName && row.roleTitle === roleTitle);
  if (!overview) throw new Error(`seed: no overview for ${roleTitle} at ${companyName}`);
  return overview;
}
