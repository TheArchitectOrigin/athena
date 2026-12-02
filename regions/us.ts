/**
 * The United States: its words and numbers. Pure data.
 */

import type { RegionPack } from "./index";

export const US: RegionPack = {
  country: "US",
  units: { distance: "mi", speed: "mph", temperature: "F", pintMl: 473 },
  weekStart: 7,
  workingHours: { days: [1, 2, 3, 4, 5], start: "09:00", end: "17:00" },
  outOfOffice: ["out\\s*of\\s*(the\\s*)?office", "\\booo\\b", "\\bpto\\b", "\\bvacation\\b", "time off", "day off", "\\bholiday\\b", "sick day", "personal day"],
  // "Springfield, IL 62701", "62701-1234": the last ZIP in the address, compared on its five digits.
  postcode: /\b(\d{5})(?:-\d{4})?\b()(?!.*\b\d{5}(?:-\d{4})?\b)/,
  examples: {
    inspection: "state inspection",
    vehicleTax: "car registration",
    localTax: "property tax",
    doctor: "primary care doctor",
    insurer: "Example Mutual",
    office: "U.S. Department of State",
    vehicleAgency: "DMV",
    vehicleRenewals: "car inspection/registration",
    postcode: "ZIP code",
  },
  todoWords: {
    health: ["pcp", "primary care", "urgent care", "flu shot", "annual physical", "ob ?gyn", "copay"],
    money: ["irs", "taxes", "w ?2", "1099", "401 ?k", "hsa", "fsa", "paycheck", "pay stub"],
  },
  sensitiveWords: ["ssns?", "social security( number)?", "routing (numbers?|no)", "aba number", "ein", "itin", "tax id", "irs", "401 ?\\(?k\\)?", "403 ?\\(?b\\)?", "roth ira", "hsa", "fsa", "medicare( number)?", "medicaid"],
  bills: {
    words: {
      housing: "Housing",
      council_tax: "Property tax",
      energy: "Electric and gas",
      water: "Water and sewer",
      broadband: "Internet",
      phone: "Phone",
      tv_licence: "TV service",
      insurance: "Home insurance",
    },
    // Matched against the payee as the bank gives it, lower case, "&" also as "and". Never shown.
    rules: [
      ["council_tax", /property tax|\btax collector\b|\bcounty treasurer\b|\btreasurer tax\b|\bassessor\b/],
      ["water", /\bwater\b|\bsewer\b|\bwastewater\b/],
      ["tv_licence", /\bdirec ?tv\b|\bdish (network|tv)\b|\byoutube ?tv\b|\bsling tv\b|\bfubo\b|\bcable tv\b/],
      ["broadband", /\bxfinity\b|\bcomcast\b|\bspectrum\b|\bcharter\b|\bcox\b|\boptimum\b|\bfios\b|\bat ?(&|and)? ?t (internet|fiber)\b|\bfrontier\b|\bcenturylink\b|\bgoogle fiber\b|\bstarlink\b|\bmediacom\b|\binternet\b|\bbroadband\b|\bfiber\b/],
      ["phone", /\bverizon\b|\bt ?mobile\b|\bat ?(&|and)? ?t\b|\bmint mobile\b|\bvisible\b|\bcricket\b|\bgoogle fi\b|\bus mobile\b|\bboost mobile\b|\bstraight talk\b|\btracfone\b|\bwireless\b|\bcellular\b|\bmobile\b|\bphone\b/],
      ["energy", /\bcon ?ed(ison)?\b|\bpg ?(&|and)? ?e\b|\bduke energy\b|\bdominion\b|\bcomed\b|\bxcel\b|\bnational grid\b|\beversource\b|\bsocal ?(gas|edison)\b|southern california edison|\bfpl\b|\bgeorgia power\b|\bpse ?(&|and)? ?g\b|\bdte\b|\bameren\b|\bentergy\b|\bpepco\b|\bpeco\b|\bbge\b|\bnicor\b|\bpeoples gas\b|\bcolumbia gas\b|\bsouthwest gas\b|\bnatural gas\b|\bgas (company|co|utility)\b|\benergy\b|\belectric(ity)?\b|\bpower (and|&) light\b/],
      ["housing", /\brent\b|\bmortgage\b|\bhoa\b|home ?owners? association|\bcondo association\b|\bproperty management\b|\bapartments?\b|\blandlord\b|\bleasing\b|\bescrow\b|\bloan servicing\b/],
      ["insurance", /renters? insurance|home ?owners? insurance|home insurance|\blemonade\b|\bhome warranty\b|american home shield/],
    ],
  },
  payments: {
    known:
      /\b(spotify|netflix|hulu|disney|peacock|paramount|apple|icloud|google|youtube|amazon prime|prime video|audible|kindle|sirius ?xm|patreon|substack|new york times|nytimes|wall street journal|wsj|washington post|github|dropbox|notion|adobe|microsoft|xbox|playstation|nintendo|strava|peloton|headspace|calm|duolingo|gym|planet fitness|equinox|la fitness|ymca|xfinity|comcast|spectrum|verizon|t mobile|at and t|att|geico|progressive|state farm|allstate|insurance|water|electric|energy|rent|mortgage|hoa)\b/,
    stop: /\b(inc|llc|corp|corporation|co|company|us|usa|na|payments?|autopay|ach|pmt|pymt|bill|billing|help|online|digital|services?|subscriptions?|recurring|www)\b/g,
  },
  // A common time-of-use peak; utilities differ.
  gridPeak: { from: "16:00", to: "21:00" },
  // 65 °F.
  degreeDayBase: 18.3,
  // US bills give gas in therms or CCF; the pack converts from m³ only, so these are the neutral pack's figures.
  gas: { correction: 1.02264, calorific: 39.5 },
};
