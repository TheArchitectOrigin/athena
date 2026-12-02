// Eventbrite against the plays contract (lib/capabilities/plays.test-kit.ts), on made-up orders.
import { test } from "node:test";
import assert from "node:assert/strict";
import { playsContract } from "../../lib/capabilities/plays.test-kit";
import manifest from "./manifest";
import server from "./server";

const orders = [
  { order_id: "9001", event: "A Made-Up Talk", date: "2026-11-11", time: "19:00", venue: "The Example Hall", town: "Exampleton", minutes: 90, link: "https://www.eventbrite.example.com/e/9001" },
  // Still to come: the hourly check leaves it until the day is past.
  { order_id: "9002", event: "An Invented Concert", date: "2026-11-20", time: "20:00", venue: "Pretend Arena", link: "https://www.eventbrite.example.com/e/9002" },
];

test("Eventbrite: past orders as other entries in Events on the day of the event, under the contract", async () => {
  const { recent } = await playsContract({ manifest, server, tools: () => ({ items: orders }) });
  assert.deepEqual(recent.entries.map((e) => [e.date, e.entry.kind, e.entry.group, e.entry.subtitle, e.entry.minutes]), [["2026-11-11", "other", "Events", "19:00 · The Example Hall, Exampleton", 90]]);
});
