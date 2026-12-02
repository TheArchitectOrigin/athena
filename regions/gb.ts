/**
 * The United Kingdom: its words, carriers and numbers. Pure data.
 */

import type { RegionPack } from "./index";

const enc = encodeURIComponent;

export const GB: RegionPack = {
  country: "GB",
  units: { distance: "mi", speed: "mph", temperature: "C", pintMl: 568 },
  weekStart: 1,
  workingHours: { days: [1, 2, 3, 4, 5], start: "09:00", end: "18:00" },
  outOfOffice: ["out\\s*of\\s*(the\\s*)?office", "\\booo\\b", "annual leave", "\\bholiday\\b", "\\bvacation\\b", "day off"],
  // "N1 2AB", "SW1A 1AA".
  postcode: /\b([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})\b/i,
  // Checked 6 Nov 2026 by opening each with a sample number: Evri, DPD, Amazon and InPost (Yodel's links now land
  // there). Royal Mail, Parcelforce and DHL refuse automated visits, so theirs follow their published link formats.
  carriers: [
    {
      id: "royal-mail",
      name: "Royal Mail",
      aliases: /^royal ?mail|^rm ?(tracked|signed)/,
      shape: /^[A-Z]{2}\d{9}GB$/,
      link: (n) => `https://www.royalmail.com/track-your-item#/tracking-results/${enc(n)}`,
    },
    {
      id: "dpd",
      name: "DPD",
      aliases: /^dpd/,
      shape: /^\d{14}$/,
      link: (n) => `https://track.dpd.co.uk/parcels/${enc(n)}`,
    },
    {
      id: "evri",
      name: "Evri",
      aliases: /^evri|^hermes/,
      shape: /^H[0-9A-Z]{15}$/,
      link: (n) => `https://www.evri.com/track/parcel/${enc(n)}`,
    },
    {
      id: "parcelforce",
      name: "Parcelforce",
      aliases: /^parcel ?force/,
      link: (n) => `https://www.parcelforce.com/track-trace?trackNumber=${enc(n)}`,
    },
    {
      id: "dhl",
      name: "DHL",
      aliases: /^dhl/,
      shape: /^JJD\d{10,20}$/,
      link: (n) => `https://www.dhl.com/gb-en/home/tracking.html?tracking-id=${enc(n)}&submit=1`,
    },
    {
      id: "amazon",
      name: "Amazon",
      aliases: /^amazon/,
      shape: /^TB[ACM]\d{9,15}$/,
      link: (n) => `https://track.amazon.co.uk/tracking/${enc(n)}`,
    },
    {
      id: "inpost",
      name: "InPost",
      aliases: /^inpost|^yodel/,
      link: (n) => `https://inpost.co.uk/tracking/result?parcel_code=${enc(n)}`,
    },
  ],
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
    carriers: "Royal Mail, DPD, UPS",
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
