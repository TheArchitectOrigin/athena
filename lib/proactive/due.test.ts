// Run: npx tsx --test lib/proactive/due.test.ts
// Due soon (due.ts) through the gate (gate.ts): its windows at 30, 7 and 0 days, the switches it follows, nudges held
// for quiet hours coming back, and the capability and source switches surviving a save.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dueKey, dueSoon, dueWindow, dueWindowEnds } from "./due";
import { DEFAULT_PROACTIVE, gate, mergeProactive, readProactive, ruleOn, switchedOn, type GateState } from "./gate";
import { defaultOn, registeredRule, sourceSwitches } from "./registry";
import { SOURCE_MANIFESTS } from "../../sources/index";
import type { DueInput, Nudge, ProactiveInput } from "./types";

const input = (today: string, dues: DueInput[], hour = "09:00"): ProactiveInput => ({
  now: new Date(`${today}T${hour}:00Z`),
  tz: "Europe/London",
  today,
  working: { days: [1, 2, 3, 4, 5], start: "09:00", end: "17:30" },
  events: [],
  sent: [],
  todos: [],
  goals: [],
  sleep: null,
  habits: [],
  travel: {},
  closed: new Set(),
  dues,
});

const passport: DueInput = { asset_id: "a1", name: "Passport", renews_on: "2026-12-31", remind: [30, 7, 0], source: null };
const mot: DueInput = { asset_id: "a2", name: "Ford Focus MOT", renews_on: "2026-12-31", remind: [30, 7, 0], source: "dvla", due_kind: "inspection", label: "Ford Focus" };

const state = (now: Date, over: Partial<GateState> = {}): GateState => ({
  now,
  tz: "Europe/London",
  prefs: readProactive(null),
  working: { days: [1, 2, 3, 4, 5], start: "09:00", end: "17:30" },
  quiet: null,
  mutes: new Map(),
  madeToday: 0,
  seen: new Set(),
  ...over,
});

test("windows: 30 to 8 days is the 30-day window, 7 to 1 the 7-day one, the day itself 0; nothing before or after", () => {
  const due = "2026-12-31";
  assert.equal(dueWindow("2026-11-30", due, [30, 7, 0]), null, "31 days out");
  assert.equal(dueWindow("2026-12-01", due, [30, 7, 0]), 30);
  assert.equal(dueWindow("2026-12-23", due, [30, 7, 0]), 30, "8 days out");
  assert.equal(dueWindow("2026-12-24", due, [30, 7, 0]), 7);
  assert.equal(dueWindow("2026-12-30", due, [30, 7, 0]), 7);
  assert.equal(dueWindow("2026-12-31", due, [30, 7, 0]), 0);
  assert.equal(dueWindow("2027-01-01", due, [30, 7, 0]), null, "passed");
  assert.equal(dueWindowEnds(due, 30, [30, 7, 0]), "2026-12-24", "the 30-day card goes when the 7-day window opens");
  assert.equal(dueWindowEnds(due, 7, [30, 7, 0]), "2026-12-31");
  assert.equal(dueWindowEnds(due, 0, [30, 7, 0]), "2027-01-01", "the day's card goes the day after");
  // An item with its own remind days: only those.
  assert.equal(dueWindow("2026-12-01", due, [14]), null);
  assert.equal(dueWindow("2026-12-20", due, [14]), 14);
});

test("Due soon speaks at 30, 7 and 0 days, once a window, with a key per window", () => {
  const at30 = dueSoon(input("2026-12-01", [passport]));
  const at7 = dueSoon(input("2026-12-24", [passport]));
  const at0 = dueSoon(input("2026-12-31", [passport]));
  assert.deepEqual([at30, at7, at0].map((x) => x.map((n) => n.key)), [[dueKey(passport, 30)], [dueKey(passport, 7)], [dueKey(passport, 0)]]);
  assert.equal(at30[0].title, "Passport is due in 30 days");
  assert.equal(at7[0].title, "Passport is due in 7 days");
  assert.equal(at0[0].title, "Passport is due today");
  assert.equal(at30[0].rule, "due_soon", "added by hand: the core switch");
  assert.equal(at30[0].expires_at, "2026-12-24T00:00:00.000Z");
  assert.equal(dueSoon(input("2026-11-30", [passport])).length, 0);
  // Inside a window on a later day: the same key, so the gate's dedupe keeps it to one.
  assert.equal(dueSoon(input("2026-12-10", [passport]))[0].key, at30[0].key);
  // A new date is a new key.
  assert.notEqual(dueSoon(input("2026-12-01", [{ ...passport, renews_on: "2026-12-30" }]))[0].key, at30[0].key);
});

test("a source's renewal follows its dues switch and uses its words; never a registration", () => {
  const [n] = dueSoon(input("2026-12-24", [mot]));
  assert.equal(n.rule, "source:dvla:dues");
  assert.equal(n.title, "MOT is due in 7 days");
  assert.equal(n.body, "Ford Focus: MOT is due on 31 December.");
  assert.equal(n.prompt, "Help me book an MOT for the Ford Focus");
  assert.ok(n.why.some((w) => w.startsWith("DVLA keeps the date up to date")));
  const [tax] = dueSoon(input("2026-12-31", [{ ...mot, asset_id: "a3", name: "Ford Focus tax", due_kind: "tax" }]));
  assert.equal(tax.title, "Car tax is due today");
  assert.equal(tax.prompt, "What do I need to renew the tax on the Ford Focus?");
});

test("the gate: a source's switch silences its dues, and each renewal kind has its own", () => {
  const now = new Date("2026-12-24T10:00:00Z");
  const both = dueSoon(input("2026-12-24", [passport, mot]));
  assert.equal(gate(both, state(now)).pass.length, 2, "both on by default");
  const sourceOff = state(now, { prefs: mergeProactive(readProactive(null), { rules: { "source:dvla": false } }) });
  assert.deepEqual(gate(both, sourceOff).pass.map((n) => n.rule), ["due_soon"]);
  const duesOff = state(now, { prefs: mergeProactive(readProactive(null), { rules: { "source:dvla:dues": false } }) });
  assert.deepEqual(gate(both, duesOff).pass.map((n) => n.rule), ["due_soon"]);
  const handOff = state(now, { prefs: mergeProactive(readProactive(null), { rules: { due_soon: false } }) });
  assert.deepEqual(gate(both, handOff).pass.map((n) => n.rule), ["source:dvla:dues"]);
});

test("a nudge held for quiet hours or the cap comes back on a later run in the same window", () => {
  const night = new Date("2026-12-24T23:30:00Z");
  const first = gate(dueSoon(input("2026-12-24", [passport], "23:30")), state(night));
  assert.equal(first.pass.length, 0);
  assert.equal(first.held[0].reason, "quiet");
  const full = gate(dueSoon(input("2026-12-25", [passport])), state(new Date("2026-12-25T09:00:00Z"), { madeToday: 4 }));
  assert.equal(full.held[0].reason, "cap");
  const morning = gate(dueSoon(input("2026-12-26", [passport])), state(new Date("2026-12-26T09:00:00Z")));
  assert.deepEqual(morning.pass.map((n) => n.key), [dueKey(passport, 7)]);
  // Once sent, the window says nothing more.
  const after = gate(dueSoon(input("2026-12-27", [passport])), state(new Date("2026-12-27T09:00:00Z"), { seen: new Set([dueKey(passport, 7)]) }));
  assert.equal(after.pass.length, 0);
});

test("switches survive a save: cap: and source: keys are kept as stored, unknown ones refused, missing ones default", () => {
  const prefs = mergeProactive(readProactive(null), { rules: { "source:dvla:dues": false, "cap:transactions:price_rise": false, "source:dvsa_mot": false } });
  const stored = JSON.parse(JSON.stringify(prefs));
  const back = readProactive(stored);
  assert.equal(back.rules["source:dvla:dues"], false);
  assert.equal(back.rules["cap:transactions:price_rise"], false);
  assert.equal(back.rules["source:dvsa_mot"], false);
  // A source not in the registry any more keeps its switch when read back (it may be added again).
  assert.equal(readProactive({ rules: { "source:gone_away:dues": false } }).rules["source:gone_away:dues"], false);
  // …but can't be set: nothing declares it.
  assert.throws(() => mergeProactive(back, { rules: { "source:gone_away:dues": true } }), /no rule called/);
  assert.throws(() => mergeProactive(back, { rules: { "cap:made:up": true } }), /no rule called/);
  assert.throws(() => mergeProactive(back, { rules: { "source:DVLA": true } }), /no rule called/);
  // The old car switch is gone: nothing carries over.
  assert.equal("car" in readProactive({ rules: { car: false } }).rules, false);
  // Missing means the registry's default: on.
  assert.equal(ruleOn(readProactive(null), "source:dvla:dues"), true);
  assert.equal(ruleOn(readProactive(null), "cap:mail:account_alert"), true);
  assert.equal(ruleOn(readProactive(null), "watch_tonight"), false);
  assert.equal(DEFAULT_PROACTIVE.rules.due_soon, true);
});

test("the registry: every source with dues gets a dues switch; any connectable service has a source switch", () => {
  for (const m of SOURCE_MANIFESTS) for (const s of sourceSwitches(m)) assert.ok(registeredRule(s.id), s.id);
  const dvla = SOURCE_MANIFESTS.find((m) => m.id === "dvla")!;
  assert.deepEqual(sourceSwitches(dvla).map((s) => [s.id, s.name]), [["source:dvla:dues", "MOT and car tax dates"]]);
  assert.ok(registeredRule("source:dvsa_mot:dues"));
  assert.ok(registeredRule("source:monzo"), "a service not yet in sources/ still has its own switch");
  assert.ok(!registeredRule("source:lichess:dues"), "Lichess keeps no dates");
  assert.equal(defaultOn("source:dvla:dues"), true);
});

test("a capability notification speaks while any of its sources is on", () => {
  const n: Pick<Nudge, "rule" | "sources"> = { rule: "cap:transactions:price_rise", sources: ["monzo", "starling"] };
  const prefs = (rules: Record<string, boolean>) => mergeProactive(readProactive(null), { rules });
  assert.equal(switchedOn(prefs({}), n), true);
  assert.equal(switchedOn(prefs({ "source:monzo": false }), n), true);
  assert.equal(switchedOn(prefs({ "source:monzo": false, "source:starling": false }), n), false);
  assert.equal(switchedOn(prefs({ "cap:transactions:price_rise": false }), n), false);
  // Hand-added payments have no source switch: only the notification's own.
  assert.equal(switchedOn(prefs({ "source:monzo": false }), { rule: "cap:transactions:price_rise", sources: ["monzo", "manual"] }), true);
});

test("an account alert skips the day's limit", () => {
  const now = new Date("2026-12-24T10:00:00Z");
  const alert: Nudge = { rule: "cap:mail:account_alert", key: "alert:x", title: "Account alert", body: "New sign-in", why: [], context: "", prompt: "", about: [], actions: [], expires_at: "2026-12-25T10:00:00Z" };
  const r = gate([alert, { ...alert, rule: "due_soon", key: "due:x" }], state(now, { madeToday: 4 }));
  assert.deepEqual(r.pass.map((n) => n.rule), ["cap:mail:account_alert"]);
  assert.equal(r.held[0].reason, "cap");
});
