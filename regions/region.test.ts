import { test } from "node:test";
import assert from "node:assert/strict";
import { distanceText, languageVariety, locale, ownerCurrency, readRegion, regionPack, regionUnitsLine, setOwnerRegion } from "../lib/region";
import { packFor, NEUTRAL } from "./index";
import { GB } from "./gb";
import { US } from "./us";
import { billTypeOf, billWord } from "../lib/house";
import { merchantKey } from "../lib/recurring";
import { carrierNames } from "../lib/carriers";
import { calendarDate, shortDate } from "../app/src/lib/format";
import { forecastHourText } from "../lib/briefing-writer";
import { money } from "../lib/spend-types";
import { trackingLink } from "../lib/carriers";
import { sensitiveLabel } from "../lib/custom-field-rules";
import { chooseContext, STARTER_CONTEXTS, type TodoContext } from "../lib/todo-context";
import { busyFromEvents, defaultHours } from "../lib/availability";
import { formatIngredient, parseIngredient, scaleIngredient } from "../lib/recipe-units";
import { messageStyle } from "../lib/writing-style";
import { RECIPE_PROMPTS } from "../netlify/lib/connectors/recipes";
import { KINDS } from "../netlify/lib/connectors/precheck";
import { emailTools } from "../netlify/lib/connectors/runner";
import { heatYear } from "../lib/work-stats";

const UK_WORDS = /\b(MOT|council tax|GP|HMRC|DVLA|Direct Line|HM Passport Office|British English|Royal Mail|ISA)\b/;
const US_WORDS = /\b(DMV|state inspection|car registration|primary care doctor|Example Mutual|Department of State|American English|USPS|ZIP code|IRS)\b/;
const contexts: TodoContext[] = STARTER_CONTEXTS.map((c, i) => ({ ...c, id: `c${i}`, archived_at: null }) as unknown as TodoContext);
const areaOf = (title: string) => contexts.find((c) => c.id === chooseContext({ title }, contexts).area_id)?.key ?? null;
const prompts = () => [RECIPE_PROMPTS["email-digest"], KINDS.renewal, JSON.stringify(emailTools()), messageStyle("email"), messageStyle("chat:slack")];

function as<T>(answer: string, fn: () => T): T {
  setOwnerRegion(readRegion(answer));
  try {
    return fn();
  } finally {
    setOwnerRegion(null);
  }
}

test("a country without a pack gets the neutral one, never GB's words", () => {
  assert.equal(packFor("DE").country, null);
  assert.deepEqual(packFor("DE").examples, NEUTRAL.examples);
  assert.equal(packFor("GB"), GB);
  assert.equal(packFor("US"), US);
  assert.equal(packFor(null), NEUTRAL);
  assert.deepEqual(packFor("DE").units, { distance: "km", speed: "km/h", temperature: "C", pintMl: 568 });
  assert.deepEqual(packFor("US", "en-US").units, { distance: "mi", speed: "mph", temperature: "F", pintMl: 473 });
});

test("an owner in Germany gets euros, German formats, kilometres and no UK words", () => {
  as("Germany", () => {
    assert.equal(locale(), "de-DE");
    assert.equal(ownerCurrency(), "EUR");
    assert.equal(regionPack().country, null);
    assert.equal(shortDate("2026-03-04T18:05:00Z"), "4. März");
    assert.equal(calendarDate("2026-03-04", true), "4. März 2026");
    assert.match(money(12.5, "EUR"), /^12,50\s€$/);
    assert.match(money(12.5, "GBP"), /^12,50\s£$/, "a record keeps its own currency");
    assert.equal(distanceText(12), "12 km");
    assert.match(forecastHourText({ time: "17:00", temp: 9.2, rain: 1.23, chance: 80, wind_ms: 6.3 } as Parameters<typeof forecastHourText>[0]), /wind 23 km\/h$/);
    assert.equal(formatIngredient(scaleIngredient(parseIngredient("1 pint milk"), 1, "metric")), "570ml milk");
    assert.equal(languageVariety(), "German");
    for (const p of prompts()) {
      assert.doesNotMatch(p, UK_WORDS);
      assert.doesNotMatch(p, /\{\{/);
    }
    assert.match(RECIPE_PROMPTS["email-digest"], /a doctor or vet appointment/);
    assert.match(RECIPE_PROMPTS["email-digest"], /Pay the property tax bill/);
    assert.equal(areaOf("Pay HMRC"), null);
    assert.equal(areaOf("Book a GP appointment"), null);
    assert.equal(areaOf("Book the dentist"), "health");
    assert.equal(sensitiveLabel("Sort code"), true, "every pack's sensitive words count everywhere");
    assert.equal(trackingLink({ tracking_number: "AB123456789GB" }), null, "a UK-only number shape isn't guessed");
    assert.equal(trackingLink({ carrier: "Royal Mail", tracking_number: "AB123456789GB" })?.carrier, "Royal Mail", "a carrier named outright still links");
    assert.match(trackingLink({ carrier: "DHL", tracking_number: "JJD0123456789" })!.url, /global-en/);
    const leave = busyFromEvents([{ start: "2026-12-07", end: "2026-12-08", allDay: true, summary: "Annual leave" }], "Europe/Berlin");
    assert.equal(leave.blockedDays.length, 0);
    assert.equal(defaultHours().start, "09:00");
  });
});

test("German formats with English words when the owner says English", () => {
  as("Germany, EUR, English", () => {
    assert.equal(locale(), "en-DE");
    assert.equal(languageVariety(), "English");
    assert.equal(money(12.5, "EUR"), "€12.50");
  });
});

test("an owner in the United States gets American English, Fahrenheit, miles and a Sunday week", () => {
  as("United States", () => {
    assert.equal(languageVariety(), "American English");
    assert.equal(ownerCurrency(), "USD");
    assert.equal(regionPack().weekStart, 7);
    assert.match(forecastHourText({ time: "17:00", temp: 10, rain: 0, wind_ms: 6.3 } as Parameters<typeof forecastHourText>[0]), /^17:00 50°, .* wind 14 mph$/);
    assert.equal(distanceText(16.09344), "10 miles");
    assert.equal(formatIngredient(scaleIngredient(parseIngredient("1 pint milk"), 1, "metric")), "475ml milk");
    const heat = heatYear([], { kind: "past", from: "2026-01-01", to: "2026-12-31", label: "2026" } as Parameters<typeof heatYear>[1], "2026-12-02", "America/New_York");
    assert.equal(new Date(`${heat.days[0].date}T12:00:00Z`).getUTCDay(), 0, "weeks start on Sunday");
  });
});

test("the GB pack keeps every UK word in one place", () => {
  as("United Kingdom", () => {
    assert.equal(regionPack(), GB);
    for (const p of prompts()) {
      assert.doesNotMatch(p, /\{\{/);
      assert.doesNotMatch(p, US_WORDS);
    }
    assert.match(RECIPE_PROMPTS["email-digest"], /council tax/);
    assert.equal(billWord("council_tax"), "Council tax");
    assert.equal(billTypeOf("hackney council"), "council_tax");
    assert.equal(carrierNames()[0], "Royal Mail");
  });
});

test("the US pack: an owner in the United States reads US words and never the UK's", () => {
  as("United States", () => {
    assert.equal(regionPack(), US);
    for (const p of prompts()) {
      assert.doesNotMatch(p, /\{\{/);
      assert.doesNotMatch(p, UK_WORDS);
    }
    assert.match(RECIPE_PROMPTS["email-digest"], /state inspection, car registration/);
    assert.match(RECIPE_PROMPTS["email-digest"], /USPS/);
    assert.equal(areaOf("Book a PCP appointment"), "health");
    assert.equal(areaOf("Book a GP appointment"), null);
    assert.equal(areaOf("Pay HMRC"), null);
    assert.equal(areaOf("Pay the IRS"), "money");
    assert.equal(sensitiveLabel("SSN"), true);
    assert.equal(busyFromEvents([{ start: "2026-12-07", end: "2026-12-08", allDay: true, summary: "PTO" }], "America/Chicago").blockedDays.length, 1);
    assert.deepEqual([defaultHours().start, defaultHours().end], ["09:00", "17:00"]);
    assert.equal(billWord("council_tax"), "Property tax");
    assert.equal(billTypeOf(merchantKey("PG&E WEB ONLINE"), "PG&E"), "energy");
    assert.equal(billTypeOf("hackney council"), null, "a UK payee isn't a US bill");
    assert.equal(merchantKey("Example Corp USA AUTOPAY"), "example");
    assert.equal(US.postcode!.exec("1600 Example Ave, Springfield, IL 62701-1234")?.[1], "62701", "the ZIP, not the house number");
    assert.equal(trackingLink({ tracking_number: "9400 1000 0000 0000 0000 00" })?.carrier, "USPS");
  });
});

test("every pack fills every example; a country without a pack keeps the fallback's bill words", () => {
  for (const pack of [GB, US]) {
    for (const [k, v] of Object.entries(pack.examples)) assert.ok(v.trim(), `${pack.country} ${k}`);
    assert.ok(pack.bills && pack.payments);
    assert.equal(pack.payments.stop.flags.includes("g"), true, "stop words are replaced throughout a name");
  }
  as("Germany", () => assert.equal(billWord("council_tax"), "Council tax", "the fallback's, until a pack says otherwise"));
});

test("the directory puts the owner's country first and keeps other countries' services back", async () => {
  const { CONNECTOR_PRESETS, regionsLine, regionTier } = await import("../lib/connector-presets");
  const monzo = CONNECTOR_PRESETS.find((p) => p.id === "monzo")!;
  const strava = CONNECTOR_PRESETS.find((p) => p.id === "strava")!;
  assert.deepEqual([regionTier(monzo, "GB"), regionTier(strava, "GB"), regionTier(monzo, "DE"), regionTier(monzo, null)], [0, 1, 2, 1]);
  assert.equal(regionsLine(monzo), "United Kingdom only");
  assert.equal(regionsLine(strava), "");
  assert.ok(CONNECTOR_PRESETS.filter((p) => regionTier(p, "DE") === 2).length > 0);
});

test("the Region setting says what units and week the country brings", () => {
  assert.equal(regionUnitsLine(readRegion("United States, USD, English")), "Miles, °F, weeks start on Sunday");
  assert.equal(regionUnitsLine(readRegion("United Kingdom")), "Miles, °C, weeks start on Monday");
  assert.equal(regionUnitsLine(readRegion("Germany")), "Kilometres, °C, weeks start on Monday");
  assert.equal(regionUnitsLine(readRegion("")), "");
});
