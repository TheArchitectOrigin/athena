/**
 * Region packs: the words, lists and numbers that depend on the owner's
 * country. A country with a pack (regions/gb.ts) gets its own; any other gets
 * the neutral pack, with units and the first day of the week read from the
 * country. A pack never borrows another country's words.
 *
 * Pure data and pure functions, shared by the server and the app. The owner's
 * country comes from lib/region.ts (regionPack()), never from here.
 */

import { GB } from "./gb";

/** A parcel carrier Athena can build a tracking link for (lib/carriers.ts). */
export interface CarrierDef {
  id: string;
  /** How the owner sees it: "Royal Mail". */
  name: string;
  /** Names it goes by in emails and forms, matched loosely. */
  aliases: RegExp;
  /** A tracking number only this carrier uses, for guessing the carrier when none is given. */
  shape?: RegExp;
  link: (number: string) => string;
}

/** Household bill types, as House and Money name them. */
export type BillKind = "housing" | "council_tax" | "energy" | "water" | "broadband" | "phone" | "tv_licence" | "insurance";

export interface RegionUnits {
  distance: "km" | "mi";
  speed: "km/h" | "mph";
  temperature: "C" | "F";
  /** Millilitres in a recipe's pint: 568 imperial, 473 US. */
  pintMl: number;
}

export interface RegionPack {
  /** ISO 3166-1 alpha-2 the pack is for, or null for the neutral pack. */
  country: string | null;
  units: RegionUnits;
  /** ISO weekday the week starts on: 1 Monday … 7 Sunday. */
  weekStart: number;
  /** Working hours when the owner hasn't given theirs: days 0 = Sunday … 6 = Saturday, and "HH:MM". */
  workingHours: { days: number[]; start: string; end: string };
  /** Calendar words that mean a day off, as regex sources, matched case-insensitively. */
  outOfOffice: string[];
  /** A postal code in an address: two groups that together make the code, compared without spaces. Null where Athena doesn't read one. */
  postcode: RegExp | null;
  /** Carriers that deliver mainly here, checked before the global ones. A carrier here replaces a global one with the same id. */
  carriers: CarrierDef[];
  /**
   * Examples the email-extraction prompts give (netlify/lib/connectors/recipes.ts, runner.ts, precheck.ts and the MCP
   * server). Each is how people there say it, lower case unless it's a name.
   */
  examples: {
    /** A vehicle's roadworthiness test: "MOT". */
    inspection: string;
    /** "car tax". */
    vehicleTax: string;
    /** A local tax bill: "council tax". */
    localTax: string;
    /** A family doctor: "GP". */
    doctor: string;
    /** An insurer, for "who it's with". */
    insurer: string;
    /** A government office that renews something: "HM Passport Office". */
    office: string;
    /** The vehicle agency: "DVLA". */
    vehicleAgency: string;
    /** A car's renewals, in a list: "car MOT/tax". */
    vehicleRenewals: string;
    /** What an address's code is called: "postcode". */
    postcode: string;
    /** Parcel carriers whose emails people get: "Royal Mail, DPD, UPS". */
    carriers: string;
  };
  /** Words that put a to-do in an area (lib/todo-context.ts), on top of the core words. Regex sources. */
  todoWords: { health: string[]; money: string[] };
  /** Field names that would hold finance or health data (lib/custom-field-rules.ts), on top of the core words. Regex sources. */
  sensitiveWords: string[];
  /** Household bills (lib/house.ts): each type's name, and payee patterns checked in order. Null where Athena has none. */
  bills: { words: Record<BillKind, string>; rules: Array<[BillKind, RegExp]> } | null;
  /** Regular payments (lib/recurring.ts): payees that bill on a cycle, and words dropped from a payee's name. */
  payments: { known: RegExp; stop: RegExp } | null;
  /** When the electricity grid is busiest and peak prices apply, local "HH:MM" from and to. Null where Athena doesn't know. */
  gridPeak: { from: string; to: string } | null;
  /** Heating degree days are counted below this mean temperature, °C. */
  degreeDayBase: number;
  /** Gas meter volume to kWh: m³ × correction × calorific value (MJ/m³) ÷ 3.6. */
  gas: { correction: number; calorific: number };
}

const PACKS: Readonly<Record<string, RegionPack>> = { GB };

/** Countries whose roads are signed in miles. */
const MILES = new Set(["GB", "US", "LR", "MM"]);
/** Countries that give the weather in Fahrenheit. */
const FAHRENHEIT = new Set(["US", "BS", "BZ", "KY", "LR", "PW", "FM", "MH"]);
/** Countries whose recipes mean the US pint. */
const US_PINT = new Set(["US", "PR", "LR"]);

/** The neutral pack: metric, a Monday week, plain words, no country's lists. */
export const NEUTRAL: RegionPack = {
  country: null,
  units: { distance: "km", speed: "km/h", temperature: "C", pintMl: 568 },
  weekStart: 1,
  workingHours: { days: [1, 2, 3, 4, 5], start: "09:00", end: "18:00" },
  outOfOffice: ["out\\s*of\\s*(the\\s*)?office", "\\booo\\b", "\\bvacation\\b", "\\bholiday\\b", "day off"],
  postcode: null,
  carriers: [],
  examples: {
    inspection: "vehicle inspection",
    vehicleTax: "vehicle tax",
    localTax: "property tax",
    doctor: "doctor",
    insurer: "Northfield Insurance",
    office: "Passport office",
    vehicleAgency: "Vehicle registry",
    vehicleRenewals: "vehicle inspection and tax",
    postcode: "postal code",
    carriers: "DHL, UPS, FedEx",
  },
  todoWords: { health: [], money: [] },
  sensitiveWords: [],
  bills: null,
  payments: null,
  gridPeak: null,
  degreeDayBase: 15.5,
  gas: { correction: 1.02264, calorific: 39.5 },
};

/** The first day of the week where people speak `locale`, from Intl where the runtime says. Monday otherwise. */
function weekStartOf(locale: string): number {
  try {
    const l = new Intl.Locale(locale) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
    const day = l.getWeekInfo?.().firstDay ?? l.weekInfo?.firstDay;
    return day && day >= 1 && day <= 7 ? day : 1;
  } catch {
    return 1;
  }
}

const neutral = new Map<string, RegionPack>();

/**
 * The pack for a country ("GB"), with `language` ("en-US") deciding the week's first day where no pack says.
 * A country without a pack gets the neutral one, with its own units. Null or unknown gets the neutral pack as it is.
 */
export function packFor(country: string | null | undefined, language?: string | null): RegionPack {
  const cc = (country ?? "").toUpperCase();
  const own = PACKS[cc];
  if (own) return own;
  if (!/^[A-Z]{2}$/.test(cc)) return NEUTRAL;
  const key = `${cc}|${language ?? ""}`;
  let p = neutral.get(key);
  if (!p) {
    p = {
      ...NEUTRAL,
      units: { distance: MILES.has(cc) ? "mi" : "km", speed: MILES.has(cc) ? "mph" : "km/h", temperature: FAHRENHEIT.has(cc) ? "F" : "C", pintMl: US_PINT.has(cc) ? 473 : 568 },
      weekStart: weekStartOf(language && language.includes("-") ? language : `und-${cc}`),
    };
    neutral.set(key, p);
  }
  return p;
}

/** Every pack, for lists that must hold whatever any pack says (sensitive field names, carriers by name). */
export const ALL_PACKS: readonly RegionPack[] = Object.values(PACKS);
