/**
 * What an owner in the United States sees: dates, money, units, words and
 * prompts, pinned in us.golden.json. The prompts are checked as text, so a
 * change to what a US owner reads shows up in review. GOLDEN_WRITE=1 rewrites
 * the file; only do that on purpose.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { distanceText, languageVariety, readRegion, setOwnerRegion } from "../lib/region";
import { calendarDate, compactTime, dayLabel, formatDateHeading, longDateTime, shortDate } from "../app/src/lib/format";
import { setUses12Hour } from "../app/src/lib/clock";
import { longDate as dayLongDate, shortDate as dayShortDate, weekdayName } from "../app/src/components/day-words";
import { dayMonth } from "../lib/proactive/words";
import { describeWhen } from "../lib/reminders";
import { forecastHourText } from "../lib/briefing-writer";
import { money } from "../lib/spend-types";
import { carrierNames, trackingLink } from "../lib/carriers";
import { sensitiveLabel } from "../lib/custom-field-rules";
import { chooseContext, STARTER_CONTEXTS, type TodoContext } from "../lib/todo-context";
import { endName, placeFor } from "../lib/receipts";
import { busyFromEvents, defaultHours } from "../lib/availability";
import { formatIngredient, parseIngredient, scaleIngredient } from "../lib/recipe-units";
import { billTypeOf, billWord, type BillType } from "../lib/house";
import { merchantKey } from "../lib/recurring";
import { RECIPE_PROMPTS } from "../netlify/lib/connectors/recipes";
import { KINDS } from "../netlify/lib/connectors/precheck";
import { emailTools } from "../netlify/lib/connectors/runner";

process.env.TZ = "UTC";
const FILE = fileURLToPath(new URL("./us.golden.json", import.meta.url));

const contexts: TodoContext[] = STARTER_CONTEXTS.map((c, i) => ({ ...c, id: `c${i}`, archived_at: null }) as unknown as TodoContext);
const areaOf = (title: string) => contexts.find((c) => c.id === chooseContext({ title }, contexts).area_id)?.key ?? null;
const TYPES: BillType[] = ["housing", "council_tax", "energy", "water", "broadband", "phone", "tv_licence", "insurance"];
/** The lines of a prompt that carry a region's words. */
const regionLines = (text: string) =>
  text
    .split("\n")
    .filter((l) => /renews or expires|appointment or a deadline|book the|a carrier's email|who it's with|the way the owner would say/i.test(l))
    .map((l) => l.trim());

function collect() {
  setUses12Hour(true);
  const now = new Date("2026-12-02T15:00:00Z");
  return {
    format: {
      compact: ["2026-12-02T14:50:00Z", "2026-12-01T09:00:00Z", "2026-10-05T09:00:00Z"].map((t) => compactTime(t, now)),
      longDateTime: longDateTime("2026-03-04T18:05:00Z"),
      shortDate: shortDate("2026-03-04T18:05:00Z"),
      heading: formatDateHeading(now),
      calendar: [calendarDate("2026-03-04"), calendarDate("1992-03-04", true)],
      dayLabel: [dayLabel(0, "2026-12-02"), dayLabel(3, "2026-12-05"), dayLabel(10, "2026-12-12")],
      days: [dayLongDate("2026-12-05", "2026-12-02"), dayShortDate("2026-12-05"), weekdayName("2026-12-05")],
      dayMonth: dayMonth("2026-12-02"),
      when: [new Date("2026-12-02T23:00:00Z"), new Date("2027-02-14T14:00:00Z")].map((at) => describeWhen(at, now, "America/New_York")),
    },
    money: [money(12.5, "USD"), money(-1234.5, "USD"), money(12.5, "GBP")],
    units: {
      language: languageVariety(),
      forecast: forecastHourText({ time: "17:00", temp: 9.2, rain: 1.23, chance: 80, wind_ms: 6.3 } as Parameters<typeof forecastHourText>[0]),
      distance: distanceText(16.09344),
      pint: formatIngredient(scaleIngredient(parseIngredient("1 pint milk"), 1, "metric")),
    },
    words: {
      carriers: carrierNames(),
      tracking: [
        { carrier: "USPS", tracking_number: "9400 1000 0000 0000 0000 00" },
        { tracking_number: "9400100000000000000000" },
        { tracking_number: "1Z999AA10123456784" },
        { tracking_number: "AB123456789GB" },
      ].map((p) => trackingLink(p)),
      sensitive: ["SSN", "Routing number", "401(k)", "HSA balance", "Shoe size", "Sort code"].map((l) => [l, sensitiveLabel(l)]),
      areas: ["Book a PCP appointment", "Get a flu shot", "File taxes with the IRS", "Move money to my 401k", "Call the plumber"].map((t) => [t, areaOf(t)]),
      postcode: [
        placeFor("12 Example Street, Springfield, IL 62701", [{ id: "p1", name: "Home", address: "12 Example St, Springfield, IL 62701-1234" }] as never)?.name ?? null,
        placeFor("12 Example Street, Springfield, IL 62702", [{ id: "p1", name: "Home", address: "12 Example St, Springfield, IL 62701" }] as never)?.name ?? null,
        endName("Example Station, 62701", []),
        endName("Union Station", []),
      ],
      leave: ["PTO", "OOO", "Vacation", "Annual leave", "Team lunch"].map((summary) => busyFromEvents([{ start: "2026-12-07", end: "2026-12-08", allDay: true, summary }], "America/New_York").blockedDays.length),
      hours: defaultHours(),
      bills: TYPES.map((t) => billWord(t)),
      billTypes: ["pg&e", "con edison", "xfinity", "verizon fios", "verizon wireless", "at&t", "city of springfield water", "county treasurer property tax", "example hoa", "lemonade renters insurance", "youtube tv", "netflix"].map((p) => [p, billTypeOf(merchantKey(p), p)]),
      payees: ["EXAMPLE CO LLC", "Example Corp USA", "Example Inc AUTOPAY"].map(merchantKey),
    },
    prompts: {
      digest: regionLines(RECIPE_PROMPTS["email-digest"]),
      renewal: KINDS.renewal,
      tools: regionLines(JSON.stringify(emailTools(), null, 1).replace(/\\"/g, '"')),
    },
  };
}

test("an owner in the United States gets US formats, units, words and prompts", () => {
  setOwnerRegion(readRegion("United States, USD, English"));
  try {
    const got = JSON.parse(JSON.stringify(collect()));
    if (process.env.GOLDEN_WRITE) writeFileSync(FILE, `${JSON.stringify(got, null, 2)}\n`);
    assert.deepEqual(got, JSON.parse(readFileSync(FILE, "utf8")));
  } finally {
    setOwnerRegion(null);
    setUses12Hour(false);
  }
});
