/**
 * For a UK owner nothing changes: dates, money, units, words and prompts as
 * Athena wrote them before it read the region, pinned in gb.golden.json.
 * Checked twice: with no Region answer (the fallback) and with "United
 * Kingdom". GOLDEN_WRITE=1 rewrites the file; only do that on purpose.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readRegion, setOwnerRegion } from "../lib/region";
import { calendarDate, compactTime, dayLabel, formatDateHeading, longDateTime, shortDate } from "../app/src/lib/format";
import { setUses12Hour } from "../app/src/lib/clock";
import { longDate as dayLongDate, shortDate as dayShortDate, weekdayName } from "../app/src/components/day-words";
import { dayMonth } from "../lib/proactive/words";
import { describeWhen } from "../lib/reminders";
import { dayWords } from "../lib/days";
import { forecastHourText } from "../lib/briefing-writer";
import { money } from "../lib/spend-types";
import { trackingLink } from "../lib/carriers";
import { sensitiveLabel } from "../lib/custom-field-rules";
import { chooseContext, STARTER_CONTEXTS, type TodoContext } from "../lib/todo-context";
import { endName, placeFor } from "../lib/receipts";
import { busyFromEvents } from "../lib/availability";
import { formatIngredient, parseIngredient, scaleIngredient } from "../lib/recipe-units";
import { messageStyle, NOTE_STYLE } from "../lib/writing-style";
import { BASE_PROMPT, lifeLogPrompt, RECIPE_PROMPTS } from "../netlify/lib/connectors/recipes";
import { KINDS } from "../netlify/lib/connectors/precheck";
import { emailTools } from "../netlify/lib/connectors/runner";
import { SYSTEM as FLOW_SYSTEM } from "../lib/flow-draft";

process.env.TZ = "UTC";
const FILE = fileURLToPath(new URL("./gb.golden.json", import.meta.url));
const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16);

const contexts: TodoContext[] = STARTER_CONTEXTS.map((c, i) => ({ ...c, id: `c${i}`, archived_at: null }) as unknown as TodoContext);
const areaOf = (title: string) => contexts.find((c) => c.id === chooseContext({ title }, contexts).area_id)?.key ?? null;

function collect() {
  setUses12Hour(false);
  const now = new Date("2026-12-02T15:00:00Z");
  return {
    format: {
      compact: ["2026-12-02T14:50:00Z", "2026-12-02T09:00:00Z", "2026-12-01T09:00:00Z", "2026-11-28T09:00:00Z", "2026-10-05T09:00:00Z"].map((t) => compactTime(t, now)),
      longDateTime: longDateTime("2026-03-04T18:05:00Z"),
      shortDate: shortDate("2026-03-04T18:05:00Z"),
      heading: formatDateHeading(now),
      calendar: [calendarDate("2026-03-04"), calendarDate("1992-03-04", true)],
      dayLabel: [dayLabel(0, "2026-12-02"), dayLabel(3, "2026-12-05"), dayLabel(10, "2026-12-12")],
      days: [dayLongDate("2026-12-05", "2026-12-02"), dayShortDate("2026-12-05"), weekdayName("2026-12-05")],
      dayMonth: dayMonth("2026-12-02"),
      when: [new Date("2026-12-02T18:00:00Z"), new Date("2026-12-05T09:00:00Z"), new Date("2027-02-14T09:00:00Z")].map((at) => describeWhen(at, now, "Europe/London")),
      dayWords: [dayWords("2026-12-03", "2026-12-02"), dayWords("2026-12-10", "2026-12-02")],
    },
    money: [money(12.5, "GBP"), money(-1234.5, "EUR"), money(3, "USD"), money(1999, "JPY")],
    units: {
      forecast: forecastHourText({ time: "17:00", temp: 9.2, rain: 1.23, chance: 80, wind_ms: 6.3 } as Parameters<typeof forecastHourText>[0]),
      pint: [formatIngredient(scaleIngredient(parseIngredient("1 pint milk"), 1, "metric")), formatIngredient(scaleIngredient(parseIngredient("600 ml stock"), 1, "imperial"))],
    },
    words: {
      tracking: [
        { carrier: "Royal Mail", tracking_number: "AB123456789GB" },
        { tracking_number: "AB123456789GB" },
        { tracking_number: "1Z999AA10123456784" },
        { carrier: "DHL", tracking_number: "JJD0123456789" },
        { carrier: "Yodel", tracking_number: "X1" },
        { carrier: "Evri", tracking_number: "H00AAA0000000000" },
      ].map((p) => trackingLink(p)),
      sensitive: ["Sort code", "NI number", "NHS number", "Shoe size", "IBAN", "Passport number"].map((l) => [l, sensitiveLabel(l)]),
      areas: ["Book a GP appointment", "Pay HMRC", "Move money to my ISA", "Collect prescription from the chemist", "Call the plumber"].map((t) => [t, areaOf(t)]),
      postcode: [
        placeFor("12 Example Road, London N1 2AB", [{ id: "p1", name: "Home", address: "12 Example Road, London N12AB" }] as never)?.name ?? null,
        endName("Example Station, N1 9AL", []),
        endName("N1 9AL", []),
      ],
      leave: ["Annual leave", "OOO", "Holiday", "Team lunch"].map((summary) => busyFromEvents([{ start: "2026-12-07", end: "2026-12-08", allDay: true, summary }], "Europe/London").blockedDays.length),
    },
    prompts: {
      note: hash(NOTE_STYLE),
      styles: (["email", "text", "whatsapp", "telegram", "chat:slack"] as const).map((c) => hash(messageStyle(c))),
      base: hash(BASE_PROMPT),
      recipes: Object.fromEntries(Object.entries(RECIPE_PROMPTS).map(([k, v]) => [k, hash(v)])),
      lifeLog: hash(lifeLogPrompt(new Set())),
      kinds: hash(JSON.stringify(KINDS)),
      emailTools: hash(JSON.stringify(emailTools())),
      flow: hash(FLOW_SYSTEM),
    },
  };
}

test("a UK owner gets what Athena wrote before it read the region", () => {
  setOwnerRegion(null);
  const fallback = JSON.parse(JSON.stringify(collect()));
  if (process.env.GOLDEN_WRITE) writeFileSync(FILE, `${JSON.stringify(fallback, null, 2)}\n`);
  const golden = JSON.parse(readFileSync(FILE, "utf8"));
  assert.deepEqual(fallback, golden, "no Region answer");
  setOwnerRegion(readRegion("United Kingdom, GBP, English"));
  try {
    assert.deepEqual(JSON.parse(JSON.stringify(collect())), golden, "Region: United Kingdom");
  } finally {
    setOwnerRegion(null);
  }
});
