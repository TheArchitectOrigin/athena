/**
 * The transit contract kits: what every journey planner, line status and departure board source's test runs, on
 * made-up fixtures. Each kit checks the manifest's capability data, sends the implementation its fixtures through an
 * `ask` that refuses any host the manifest doesn't list, and checks a refused or failed request is no answer rather
 * than an error.
 *
 *   routeContract("TfL", {
 *     manifest, implementation: tflRoute,
 *     inside: [islington], outside: [bristol],
 *     answer: (url) => ({ journeys: [...] }),
 *     cases: [{ q: { from, to, arriveBy, mode: "transit" }, expect: { minutes: 24, mode: "transit" } }],
 *   });
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { storageKeyOf, type SourceManifest } from "../sources/types";
import type { BookingLike } from "../trip-text";
import {
  departuresCapabilityProblems,
  linesCapabilityProblems,
  readLineStatus,
  readTrainStatus,
  routeCapabilityProblems,
  type AskJson,
  type DeparturesImplementation,
  type DepartureWhere,
  type LineStatus,
  type LinesImplementation,
  type Route,
  type RouteCapability,
  type RouteImplementation,
  type RouteQuery,
  type Spot,
  type TrainStatus,
} from "./transit";

type Manifest = Pick<SourceManifest, "id" | "hosts" | "connections" | "capabilities">;
/** What a fixture answers for one request: the parsed JSON, or null for a failed request. */
export type Answer = (url: URL, init: RequestInit) => unknown | null;

export const TEST_KEY = "contract-kit-key-5e1d";

/** An ask that answers from the fixture and records each request; a host the manifest doesn't list fails the test. */
export function fixtureAsk(hosts: readonly string[], answer: Answer): { ask: AskJson; urls: URL[]; strangers: string[] } {
  const urls: URL[] = [];
  const strangers: string[] = [];
  const ask: AskJson = async (url, init = {}) => {
    const u = new URL(url);
    urls.push(u);
    if (!hosts.includes(u.hostname)) {
      strangers.push(u.hostname);
      return null;
    }
    return answer(u, init);
  };
  return { ask, urls, strangers };
}

const refused: Answer = () => null;

function connectionProvides(m: Manifest, cap: string) {
  assert.ok(
    m.connections.some((c) => (c.provides as string[]).includes(cap)),
    `a connection provides ${cap}`,
  );
}

// ---------- transit.route ----------

export interface RouteContractFixtures {
  manifest: Manifest;
  implementation: RouteImplementation;
  /** Places it plans journeys from, and places it doesn't. */
  inside: Spot[];
  outside: Spot[];
  answer: Answer;
  /** Each journey and what it should give; null for none. The source is filled in by the kit. */
  cases: Array<{ q: RouteQuery; expect: Omit<Route, "source"> | null }>;
  /** The key it's asked with; null for a source that needs none. Defaults to TEST_KEY. */
  key?: string | null;
}

export function routeContract(name: string, f: RouteContractFixtures): void {
  const cap = f.manifest.capabilities["transit.route"] as RouteCapability | undefined;
  const source = storageKeyOf(f.manifest.id);
  const key = f.key === undefined ? TEST_KEY : f.key;

  test(`${name}: transit.route in the manifest names it, its ways of travelling and its costs, and a connection provides it`, () => {
    assert.deepEqual(routeCapabilityProblems(cap), []);
    connectionProvides(f.manifest, "transit.route");
  });

  test(`${name}: covers its own area and not elsewhere`, () => {
    for (const p of f.inside) assert.equal(f.implementation.covers(p), true, `covers ${JSON.stringify(p)}`);
    for (const p of f.outside) assert.equal(f.implementation.covers(p), false, `doesn't cover ${JSON.stringify(p)}`);
  });

  test(`${name}: each journey reads as a Route from its own hosts, in a way of travelling it lists, never holding the key`, async () => {
    for (const c of f.cases) {
      assert.ok(cap?.modes.includes(c.q.mode), `${c.q.mode} is in the manifest's modes`);
      const { ask, strangers } = fixtureAsk(f.manifest.hosts, f.answer);
      const r = await f.implementation.route(c.q, key, ask);
      assert.deepEqual(strangers, [], "only the manifest's hosts are asked");
      assert.deepEqual(r, c.expect === null ? null : { ...c.expect, source }, `${c.q.mode} journey`);
      if (r) {
        assert.ok(Number.isInteger(r.minutes) && r.minutes > 0, "whole minutes");
        if (key) assert.ok(!JSON.stringify(r).includes(key), "the key isn't in the answer");
      }
    }
  });

  test(`${name}: a refused or failed request is no route, never an error`, async () => {
    for (const c of f.cases) assert.equal(await f.implementation.route(c.q, key, fixtureAsk(f.manifest.hosts, refused).ask), null);
  });
}

// ---------- transit.lines ----------

export interface LinesContractFixtures {
  manifest: Manifest;
  implementation: LinesImplementation;
  answer: Answer;
  /** The lines the fixture says aren't running normally. */
  expect: LineStatus[];
  /** Journey titles from the source's history, and the usual lines they give, busiest first. */
  history: { titles: string[]; expect: string[] };
  key?: string | null;
}

export function linesContract(name: string, f: LinesContractFixtures): void {
  const key = f.key === undefined ? TEST_KEY : f.key;

  test(`${name}: transit.lines in the manifest names it, and a connection provides it`, () => {
    assert.deepEqual(linesCapabilityProblems(f.manifest.capabilities["transit.lines"]), []);
    connectionProvides(f.manifest, "transit.lines");
  });

  test(`${name}: lines not running normally read as LineStatus with a level, from its own hosts`, async () => {
    const { ask, strangers } = fixtureAsk(f.manifest.hosts, f.answer);
    const got = await f.implementation.disrupted(key, ask);
    assert.deepEqual(strangers, []);
    assert.deepEqual(got, f.expect);
    for (const l of got ?? []) assert.deepEqual(readLineStatus(l), l, `${l.id} is a LineStatus`);
    if (key) assert.ok(!JSON.stringify(got).includes(key));
  });

  test(`${name}: a refused request is null, never an error or an empty list`, async () => {
    assert.equal(await f.implementation.disrupted(key, fixtureAsk(f.manifest.hosts, refused).ask), null);
  });

  test(`${name}: the usual lines come from its own journey history`, () => {
    assert.deepEqual(f.implementation.usualLines(f.history.titles), f.history.expect);
    assert.deepEqual(f.implementation.usualLines([]), []);
  });
}

// ---------- transit.departures ----------

export interface DeparturesContractFixtures {
  manifest: Manifest;
  implementation: DeparturesImplementation;
  answer: Answer;
  /** Where its board covers, and where it doesn't. */
  covers: DepartureWhere[];
  notCovers: DepartureWhere[];
  /** Station names and the ids it gives them; null for a name it shouldn't guess. */
  stations: Array<[string, string | null]>;
  now: Date;
  cases: Array<{ booking: BookingLike; expect: Omit<TrainStatus, "checked_at" | "source"> | null }>;
  key?: string | null;
}

export function departuresContract(name: string, f: DeparturesContractFixtures): void {
  const key = f.key === undefined ? TEST_KEY : f.key;
  const source = storageKeyOf(f.manifest.id);
  const env = () => undefined;

  test(`${name}: transit.departures in the manifest names it and its station codes, and a connection provides it`, () => {
    assert.deepEqual(departuresCapabilityProblems(f.manifest.capabilities["transit.departures"]), []);
    connectionProvides(f.manifest, "transit.departures");
  });

  test(`${name}: covers trains leaving where its board does, and stations by name`, () => {
    for (const w of f.covers) assert.equal(f.implementation.covers(w), true, JSON.stringify(w));
    for (const w of f.notCovers) assert.equal(f.implementation.covers(w), false, JSON.stringify(w));
    for (const [n, id] of f.stations) assert.equal(f.implementation.stationId(n), id, n);
  });

  test(`${name}: each booking reads as a TrainStatus from its own hosts, carrying its source`, async () => {
    for (const c of f.cases) {
      const { ask, strangers } = fixtureAsk(f.manifest.hosts, f.answer);
      const got = await f.implementation.status(c.booking, { key, now: f.now, ask, env });
      assert.deepEqual(strangers, []);
      assert.deepEqual(got, c.expect === null ? null : { ...c.expect, source, checked_at: f.now.toISOString() }, c.booking.title);
      if (got) assert.deepEqual(readTrainStatus(got), got);
      if (got && key) assert.ok(!JSON.stringify(got).includes(key));
    }
  });

  test(`${name}: a refused request is no status, never an error`, async () => {
    for (const c of f.cases) assert.equal(await f.implementation.status(c.booking, { key, now: f.now, ask: fixtureAsk(f.manifest.hosts, refused).ask, env }), null);
  });
}
