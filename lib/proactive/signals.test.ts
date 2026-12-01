// Run: npx tsx --test lib/proactive/signals.test.ts
// The signal port (signals.ts): kept as pending, a Team event each, held for quiet hours and sent after, let go
// when switched off, and keys that carry no names.
import { test } from "node:test";
import assert from "node:assert/strict";
import { deliverSignalsWith, signalWith, type Signal, type SignalPorts } from "./signals";
import { mergeProactive, readProactive } from "./gate";
import type { Nudge } from "./types";

function memory() {
  const pending = new Map<string, Signal>();
  const events: Array<{ rule: string; key: string }> = [];
  const ports: SignalPorts = {
    put: async (s) => (pending.has(s.key) ? false : (pending.set(s.key, s), true)),
    pending: async () => [...pending.values()],
    drop: async (k) => void pending.delete(k),
    event: async (s) => void events.push({ rule: s.rule, key: s.key }),
  };
  return { ports, pending, events };
}

const rise: Signal = { rule: "cap:transactions:price_rise", key: "pay-up:Ab3_x-9:2026-12-01", title: "Netflix costs more now", body: "Open Money to see both prices.", why: [], url: "/#/money", sources: ["monzo"], expires_at: "2026-12-09T00:00:00Z" };

const deliver = (sent: string[]) => ({ canPush: true, send: async (p: { title: string }) => void sent.push(p.title), quiet: null, url: (id: string) => `/#/ask/nudge/${id}`, pushed: async () => undefined });
const state = (now: Date, rules: Record<string, boolean> = {}, madeToday = 0) => ({
  now,
  tz: "Europe/London",
  prefs: mergeProactive(readProactive(null), { rules }),
  working: { days: [1, 2, 3, 4, 5], start: "09:00", end: "17:30" },
  quiet: null,
  mutes: new Map(),
  madeToday,
  seen: async () => new Set<string>(),
});

test("a signal is kept once, with a Team event that carries its rule and key only", async () => {
  const m = memory();
  assert.equal(await signalWith(m.ports, rise), true);
  assert.equal(await signalWith(m.ports, rise), false, "the same key twice is one");
  assert.deepEqual(m.events, [{ rule: rise.rule, key: rise.key }]);
  // Not a registered notification, or a key with a name in it: refused.
  assert.equal(await signalWith(m.ports, { ...rise, rule: "cap:made:up" }), false);
  assert.equal(await signalWith(m.ports, { ...rise, key: "pay-up:Netflix UK:2026-12-01" }), false);
});

test("held for quiet hours, it goes out on a later run; switched off, it's let go", async () => {
  const m = memory();
  await signalWith(m.ports, rise);
  const sent: string[] = [];
  const records: Nudge[] = [];
  const record = async (n: Nudge) => (records.push(n), { id: `n${records.length}` });
  const night = await deliverSignalsWith(m.ports, state(new Date("2026-12-02T23:30:00Z")), record, deliver(sent));
  assert.deepEqual(night, { sent: 0, held: 1 });
  assert.equal(m.pending.size, 1, "still pending");
  const full = await deliverSignalsWith(m.ports, state(new Date("2026-12-03T09:00:00Z"), {}, 4), record, deliver(sent));
  assert.deepEqual(full, { sent: 0, held: 1 }, "past the day's limit: tomorrow");
  const morning = await deliverSignalsWith(m.ports, state(new Date("2026-12-04T09:00:00Z")), record, deliver(sent));
  assert.deepEqual(morning, { sent: 1, held: 0 });
  assert.deepEqual(sent, ["Netflix costs more now"]);
  assert.equal(records[0].url, "/#/money");
  assert.equal(m.pending.size, 0);

  await signalWith(m.ports, { ...rise, key: "pay-up:Ab3_x-9:2026-12-05" });
  const off = await deliverSignalsWith(m.ports, state(new Date("2026-12-05T09:00:00Z"), { "source:monzo": false }), record, deliver(sent));
  assert.deepEqual(off, { sent: 0, held: 0 });
  assert.equal(m.pending.size, 0, "its only bank is switched off: let go");
});
