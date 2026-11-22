import type { ScoreFitInput } from "@/lib/ai/score-fit";
import { DEFAULT_PREFERENCES } from "@/lib/preferences/schema";

export const scoreInput: ScoreFitInput = {
  posting: {
    roleTitle: "Senior Product Designer",
    companyName: "Northwind Traders",
    location: "Rotterdam, Netherlands",
    workMode: "hybrid",
    compMin: null,
    compMax: null,
    compCurrency: null,
    bodyMd: "Own the design system for the buying flow.\nWork with research and engineering.\nHybrid, three days in the office.",
  },
  headline: "Product designer",
  resumeMd: "Eight years of product design.\nLed a design system at a logistics company.",
  preferences: {
    ...DEFAULT_PREFERENCES,
    titles: ["Product Designer"],
    seniority: ["senior", "manager"],
    locations: ["Rotterdam"],
    workModes: ["hybrid"],
    mustHaves: ["Design systems"],
  },
};
