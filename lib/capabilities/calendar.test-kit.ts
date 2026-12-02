/**
 * The calendar contract kit: what every calendar source's test runs (sources/<id>/<id>.test.ts), on a stand-in for
 * its own API with made-up calendars and events. It checks list_events and the calendar picker against
 * lib/capabilities/calendar.ts, that the writes the source offers are only the map's (lib/capabilities/writes.ts) and
 * only with their switches on, and that each of the adapter's request gates refuses a request outside the shape it
 * allows (answering an invite, moving, adding and removing an event).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { calendarChoiceProblems, listedEventProblems, readListedEvents } from "./calendar";
import { writeCapabilityOf } from "./writes";

type Reply = { text: string; isError: boolean };

/** One of the adapter's checks on a write request: what it must let through, and what it must refuse. */
export interface CalendarGate {
  name: string;
  check(req: unknown): boolean;
  allows: unknown[];
  refuses: unknown[];
}

export interface CalendarKitSubject {
  source: string;
  /** list_events across a range holding the stand-in's events. */
  listEvents(): Promise<Reply>;
  /** The picker's calendars. */
  choices(): Promise<unknown[]>;
  /** The tools offered with the invites and events switches off, and on. */
  tools(switchesOn: boolean): string[];
  /** The capabilities the source's manifest provides, of calendar.rsvp and calendar.write. */
  writes: Array<"calendar.rsvp" | "calendar.write">;
  gates: CalendarGate[];
}

/** Register the contract's tests for one calendar source. */
export function calendarContract(s: CalendarKitSubject): void {
  test(`${s.source}: list_events answers in the contract's shape`, async () => {
    const r = await s.listEvents();
    assert.equal(r.isError, false, r.text);
    const listed = readListedEvents(r.text);
    assert.ok(listed, "a list_events reply");
    assert.ok(listed!.events.length > 0, "the stand-in's events come back");
    for (const e of listed!.events) assert.deepEqual(listedEventProblems(e), [], JSON.stringify(e));
  });

  test(`${s.source}: the picker's calendars answer in the contract's shape`, async () => {
    const choices = await s.choices();
    assert.ok(choices.length > 0);
    for (const c of choices) assert.deepEqual(calendarChoiceProblems(c), [], JSON.stringify(c));
  });

  test(`${s.source}: writes are the map's, offered only with their switches on`, () => {
    const off = s.tools(false).filter((t) => writeCapabilityOf(t));
    assert.deepEqual(off, [], "no write with the switches off");
    const on = s.tools(true).flatMap((t) => (writeCapabilityOf(t) ? [writeCapabilityOf(t)!] : []));
    assert.deepEqual([...new Set(on)].sort(), [...s.writes].sort());
  });

  for (const g of s.gates)
    test(`${s.source}: ${g.name} refuses a request outside its shape`, () => {
      for (const req of g.allows) assert.equal(g.check(req), true, `${g.name} should allow ${JSON.stringify(req)}`);
      for (const req of g.refuses) assert.equal(g.check(req), false, `${g.name} should refuse ${JSON.stringify(req)}`);
    });
}
