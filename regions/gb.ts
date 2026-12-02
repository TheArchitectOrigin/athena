/**
 * The United Kingdom: its words and numbers. Pure data.
 */

import type { RegionPack } from "./index";

export const GB: RegionPack = {
  country: "GB",
  units: { distance: "mi", speed: "mph", temperature: "C", pintMl: 568 },
  weekStart: 1,
  workingHours: { days: [1, 2, 3, 4, 5], start: "09:00", end: "18:00" },
  outOfOffice: ["out\\s*of\\s*(the\\s*)?office", "\\booo\\b", "annual leave", "\\bholiday\\b", "\\bvacation\\b", "day off"],
  // "N1 2AB", "SW1A 1AA".
  postcode: /\b([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})\b/i,
  examples: {
    inspection: "MOT",
    vehicleTax: "car tax",
    localTax: "council tax",
    doctor: "GP",
    insurer: "Direct Line",
    office: "HM Passport Office",
    vehicleAgency: "DVLA",
    vehicleRenewals: "car MOT/tax",
    postcode: "postcode",
  },
  todoWords: { health: ["gp", "chemist", "jab", "surgery appointment"], money: ["self assessment", "hmrc", "isa", "payslip"] },
  sensitiveWords: ["sort codes?", "national insurance", "ni number", "nhs number"],
  bills: {
    words: {
      housing: "Rent or mortgage",
      council_tax: "Council tax",
      energy: "Energy",
      water: "Water",
      broadband: "Broadband",
      phone: "Phone",
      tv_licence: "TV licence",
      insurance: "Home insurance",
    },
    rules: [
      ["tv_licence", /\btv ?licen[cs]/],
      ["council_tax", /\bcouncil\b|\bborough\b|\bctax\b/],
      ["water", /\bwater\b|\bthames\b|severn trent|\banglian\b|united utilities|dwr cymru|\baffinity\b|\bwessex\b|\bscottish water\b/],
      ["energy", /\boctopus\b|british gas|\bedf\b|\be ?on\b|\bovo\b|scottish power|\bsse\b|so energy|utility warehouse|\boutfox\b|shell energy|\bbulb\b|\benergy\b|\belectric(ity)?\b|\bgas\b/],
      ["broadband", /broadband|\bfibre\b|virgin media|\bplusnet\b|talk ?talk|\bhyperoptic\b|\bzen internet\b|\bbt\b|\bsky\b|\bcuckoo\b|\bonestream\b|\binternet\b/],
      ["phone", /\bee\b|\bo2\b|\bthree\b|\bgiffgaff\b|\bvodafone\b|tesco mobile|\bvoxi\b|\bsmarty\b|\blebara\b|\bid mobile\b|\bmobile\b|\bphone\b/],
      ["housing", /\brent\b|\bmortgage\b|\blettings?\b|\blandlord\b|\bletting agents?\b/],
      ["insurance", /home ?insurance|\bcontents\b|\bbuildings insurance\b|\bhomeserve\b|home emergency|boiler cover|\bhome cover\b/],
    ],
  },
  payments: {
    known:
      /\b(spotify|netflix|disney|apple|icloud|google|youtube|amazon prime|prime video|audible|kindle|now tv|nowtv|paramount|dazn|sky|bt|virgin media|vodafone|ee|o2|three|giffgaff|patreon|substack|guardian|economist|times|ft|financial times|github|dropbox|notion|adobe|microsoft|xbox|playstation|nintendo|strava|headspace|calm|duolingo|gym|puregym|the gym|better|nuffield|david lloyd|council tax|tv licence|tv licensing|water|energy|octopus|british gas|edf|eon|ovo|insurance|aviva|admiral|direct line|rent|mortgage)\b/,
    stop: /\b(ltd|limited|plc|llc|inc|uk|gb|gbr|eu|london|payments?|dd|direct debit|subscriptions?|bill|billing|help|online|digital|services?|www)\b/g,
  },
  gridPeak: { from: "16:00", to: "19:00" },
  degreeDayBase: 15.5,
  gas: { correction: 1.02264, calorific: 39.5 },
};
