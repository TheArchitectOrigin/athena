// The health capability: the lists Settings → Health and the merge read come from the manifests, a made-up sixth
// source joins them without a change to core files, and the contract kit runs on it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SOURCE_MANIFESTS } from "../../sources/index";
import { SOURCE_SERVERS } from "../../sources/server";
import { defineServer, capabilityOf } from "../../netlify/lib/sources";
import { defineSource } from "../sources/types";
import { healthContract } from "./health.test-kit";
import "./health.server";
import {
  CAN_SEND,
  checkHealthDay,
  DEFAULT_PREFS,
  daySummary,
  HEALTH,
  HEALTH_DAY_SOURCES,
  HEALTH_SOURCES,
  healthCapabilityProblems,
  healthChoices,
  healthListsOf,
  healthSourceOfProvider,
  healthSourcesOf,
  mergeSources,
  providerOfHealthSource,
  SOURCE_NAMES,
  type HealthAccount,
  type HealthCapability,
  type HealthImplementation,
} from "./health";

test("today's lists, worked out from the manifests: the same sources, names, order and defaults as before", () => {
  assert.deepEqual([...HEALTH_SOURCES], ["apple_health", "strava", "oura", "withings", "whoop", "polar", "manual", "athena_checkin"]);
  assert.deepEqual({ ...SOURCE_NAMES }, { apple_health: "Apple Health", strava: "Strava", oura: "Oura", withings: "Withings", whoop: "Whoop", polar: "Polar", manual: "Added by hand", athena_checkin: "Check-ins" });
  assert.deepEqual(CAN_SEND, {
    sleep: ["oura", "whoop", "polar", "withings", "apple_health"],
    steps: ["apple_health", "oura", "polar", "withings"],
    weight: ["withings", "apple_health"],
    workouts: ["apple_health", "strava", "whoop", "polar", "oura"],
    nutrition: ["apple_health", "oura"],
    mind: ["apple_health", "oura"],
  });
  assert.deepEqual(DEFAULT_PREFS, { sleep: "oura", steps: "apple_health", weight: "withings", workouts: "apple_health", nutrition: "apple_health", mind: "apple_health" });
  assert.deepEqual([...HEALTH_DAY_SOURCES], ["apple_health", "strava", "oura", "withings", "whoop", "polar"], "athena_health_day takes the Shortcut and the accounts, never typed-in figures or check-ins");
});

test("every manifest that lists health says which figures it sends, and its server implements day()", () => {
  for (const m of SOURCE_MANIFESTS.filter((m) => m.capabilities.health && m.account === false)) assert.deepEqual(healthCapabilityProblems(m.capabilities.health), [], `${m.id}: a phone's figures`);
  const health = SOURCE_MANIFESTS.filter((m) => m.capabilities.health && m.account !== false);
  assert.ok(health.length >= 5);
  for (const m of health) {
    assert.deepEqual(healthCapabilityProblems(m.capabilities.health), [], m.id);
    const impl = capabilityOf(SOURCE_SERVERS.find((s) => s.id === m.id), "health");
    assert.equal(typeof impl?.day, "function", `${m.id}: sources/${m.id}/server.ts implements health`);
    assert.equal(healthSourceOfProvider(m.id), m.id.replace(/-/g, "_"));
    assert.equal(providerOfHealthSource(m.id.replace(/-/g, "_")), m.id);
  }
  assert.equal(healthSourceOfProvider("todoist"), undefined, "an account that isn't a health account");
});

test("a manifest's health capability is checked: known figures, whole-number places, notes for figures it sends", () => {
  assert.deepEqual(healthCapabilityProblems({ metrics: { sleep: 10 } }), []);
  assert.match(healthCapabilityProblems({}).join(), /at least one/);
  assert.match(healthCapabilityProblems({ metrics: { hydration: 10 } }).join(), /unknown figure hydration/);
  assert.match(healthCapabilityProblems({ metrics: { sleep: 0.5 } }).join(), /whole number/);
  assert.match(healthCapabilityProblems({ metrics: { sleep: 10 }, notes: { weight: { chosen: "Scales" } } }).join(), /doesn't send/);
  assert.match(healthCapabilityProblems({ metrics: { sleep: 10 }, notes: { sleep: { shown: "x" } } }).join(), /chosen or alongside as text/);
  assert.match(healthCapabilityProblems({ metrics: { sleep: 10 }, extra: true }).join(), /unknown field extra/);
  assert.deepEqual(healthCapabilityProblems({ metrics: { sleep: 10 }, nightScore: "recharge" }), []);
  assert.match(healthCapabilityProblems({ metrics: { sleep: 10 }, nightScore: "readiness" }).join(), /recovery or recharge/);
});

// ---------- A sixth source, made up: one folder's worth, no core edits ----------

const kestrel = defineSource({
  id: "kestrel-band",
  label: "Kestrel",
  tagline: "A made-up wristband",
  icon: "heart",
  category: "health",
  order: 650,
  regions: "*",
  hosts: ["api.kestrel.example"],
  url: "https://api.kestrel.example/v1",
  auth: "oauth",
  scope: "read",
  connections: [{ id: "oauth", auth: "oauth", via: "direct", provides: ["health"] }],
  capabilities: {
    health: { metrics: { sleep: 15, steps: 25 }, notes: { sleep: { chosen: "Kestrel reads sleep from the band's motion." } } } satisfies HealthCapability,
  },
  readTools: ["day_summary"],
  recipes: ["life-log"],
  help: "Made up for this test.",
});

/** The band's made-up days, answered by its day_summary tool. */
const BAND: Record<string, unknown> = {
  "2026-11-06": { date: "2026-11-06", sleep_minutes: 455, steps: 8120 },
  "2026-11-05": {},
};
let bandDown = false;
const band: HealthAccount = {
  async call(name, args) {
    if (bandDown) return { isError: true, text: "Kestrel signed you out. Sign in again." };
    if (name !== "day_summary") return { isError: true, text: `No tool ${name}` };
    return { text: JSON.stringify(BAND[String(args.date)] ?? {}) };
  },
};
const kestrelHealth: HealthImplementation = { tools: ["day_summary"], withhold: [], day: daySummary };

test("a sixth health source joins the lists and Settings → Health's choices from its manifest alone", () => {
  const lists = healthListsOf(healthSourcesOf([...SOURCE_MANIFESTS, kestrel]));
  assert.deepEqual(lists.keys, ["apple_health", "strava", "oura", "withings", "whoop", "polar", "kestrel_band", "manual", "athena_checkin"]);
  assert.equal(lists.names.kestrel_band, "Kestrel");
  assert.deepEqual(lists.canSend.sleep, ["oura", "kestrel_band", "whoop", "polar", "withings", "apple_health"], "its place, 15, puts it after Oura");
  assert.deepEqual(lists.canSend.steps, ["apple_health", "oura", "kestrel_band", "polar", "withings"]);
  assert.ok(!lists.canSend.weight.includes("kestrel_band"), "only the figures it lists");
  assert.deepEqual(lists.defaults, DEFAULT_PREFS, "the defaults stay with the sources ranked first");
  assert.equal(lists.sources.find((s) => s.key === "kestrel_band")?.mark, "kestrel-band", "its logo is its source id");

  // The picker: connected, it's a choice for sleep and steps; picked, it leads.
  const state = { can_send: lists.canSend, connected: ["apple_health", "kestrel_band"], prefs: { ...lists.defaults } };
  assert.deepEqual(healthChoices("sleep", state), { choices: ["kestrel_band", "apple_health"], current: "kestrel_band" });
  assert.deepEqual(healthChoices("steps", { ...state, prefs: { ...state.prefs, steps: "kestrel_band" } }), { choices: ["apple_health", "kestrel_band"], current: "kestrel_band" });
  assert.deepEqual(healthChoices("weight", state), { choices: ["apple_health"], current: "apple_health" });

  // Its days merge like any other source's.
  const merged = mergeSources([{ source: "kestrel_band", sleep_minutes: 455 }, { source: "apple_health", sleep_minutes: 430, steps: 9000 }], { ...DEFAULT_PREFS, sleep: "kestrel_band" });
  assert.deepEqual([merged.sleep_minutes, merged.steps], [455, 9000]);
});

test("a source whose connection provides health must implement it, and one that doesn't can't", () => {
  // @ts-expect-error: capabilities.health is required, because its connection provides health
  defineServer(kestrel, {});
  defineServer(kestrel, { capabilities: { health: kestrelHealth } });
  const plain = defineSource({ ...kestrel, connections: [{ id: "oauth", auth: "oauth", via: "direct", provides: [] }], capabilities: {} });
  // @ts-expect-error: no connection provides health, so there's nothing to implement
  defineServer(plain, { capabilities: { health: kestrelHealth } });
  assert.ok(HEALTH.sources.every((s) => s.key !== "kestrel_band"), "the made-up source isn't in the real registry");
});

test("checkHealthDay: the account's source wins over the answer's, a day with nothing or that won't read is null", () => {
  assert.deepEqual(checkHealthDay({ date: "2026-11-06", source: "oura", steps: 10 }, "kestrel_band", "2026-11-07"), { date: "2026-11-06", source: "kestrel_band", steps: 10 });
  assert.equal(checkHealthDay({ date: "2026-11-06", workouts: [] }, "kestrel_band", "2026-11-07"), null);
  assert.equal(checkHealthDay({ date: "2026-11-06", nonsense: 1 }, "kestrel_band", "2026-11-07"), null);
  assert.equal(checkHealthDay(null, "kestrel_band", "2026-11-07"), null);
});

healthContract("Kestrel (made up)", {
  manifest: kestrel,
  implementation: kestrelHealth,
  today: "2026-11-07",
  fixtures: () => {
    bandDown = false;
  },
  refused: () => {
    bandDown = true;
  },
  open: async () => band,
  days: [
    { date: "2026-11-06", expect: { sleep_minutes: 455, steps: 8120 } },
    { date: "2026-11-05", expect: null },
  ],
});
