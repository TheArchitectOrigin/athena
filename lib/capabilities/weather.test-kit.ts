/**
 * The weather contract kit: what every weather source's test runs, on made-up fixtures, Open-Meteo's included
 * (lib/capabilities/weather.test.ts). It checks the past days, today's hours and the days ahead read as the contract's
 * shapes in SI units, that only the source's hosts are asked, and that a failed request is no answer rather than an
 * error.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readForecastDay, readForecastHour, WAKING_HOURS, type DayWeather, type WeatherImplementation } from "./weather";
import type { Spot } from "./transit";

export type WeatherAnswer = (url: URL) => unknown | null;

function fixtureFetch(hosts: readonly string[], answer: WeatherAnswer): { f: typeof fetch; strangers: string[]; urls: URL[] } {
  const strangers: string[] = [];
  const urls: URL[] = [];
  const f = (async (input: string | URL) => {
    const u = new URL(String(input));
    urls.push(u);
    if (!hosts.includes(u.hostname)) {
      strangers.push(u.hostname);
      return new Response("", { status: 403 });
    }
    const body = answer(u);
    return body === null ? new Response("", { status: 503 }) : new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  return { f, strangers, urls };
}

export interface WeatherContractFixtures {
  implementation: WeatherImplementation;
  hosts: string[];
  answer: WeatherAnswer;
  spot: Spot;
  past: { dates: string[]; today: string; expect: Record<string, DayWeather> };
  hours: { date: string; count: number };
  days: { from: string; to: string; count: number };
  key?: string | null;
}

export function weatherContract(name: string, f: WeatherContractFixtures): void {
  const key = f.key ?? null;

  test(`${name}: past days, by date, only those asked and only before today`, async () => {
    const { f: fetchImpl, strangers } = fixtureFetch(f.hosts, f.answer);
    const got = await f.implementation.past(f.spot, f.past.dates, f.past.today, { key, fetch: fetchImpl });
    assert.deepEqual(strangers, []);
    assert.deepEqual(Object.fromEntries(got), f.past.expect);
    for (const d of got.keys()) assert.ok(f.past.dates.includes(d) && d < f.past.today, d);
  });

  test(`${name}: today's waking hours and the days ahead, in °C, mm and m/s`, async () => {
    const { f: fetchImpl, strangers } = fixtureFetch(f.hosts, f.answer);
    const hours = await f.implementation.hours(f.spot, f.hours.date, { key, fetch: fetchImpl });
    assert.equal(hours?.length, f.hours.count);
    for (const h of hours ?? []) {
      assert.deepEqual(readForecastHour(h), h, h.time);
      const hr = Number(h.time.slice(0, 2));
      assert.ok(hr >= WAKING_HOURS.from && hr <= WAKING_HOURS.to, h.time);
    }
    const days = await f.implementation.days(f.spot, f.days.from, f.days.to, { key, fetch: fetchImpl });
    assert.equal(days?.length, f.days.count);
    for (const d of days ?? []) assert.deepEqual(readForecastDay(d), d, d.date);
    assert.deepEqual(strangers, []);
  });

  test(`${name}: a failed request is no answer, never an error`, async () => {
    const { f: down } = fixtureFetch(f.hosts, () => null);
    assert.equal((await f.implementation.past(f.spot, f.past.dates, f.past.today, { key, fetch: down })).size, 0);
    assert.equal(await f.implementation.hours(f.spot, f.hours.date, { key, fetch: down }), null);
    assert.equal(await f.implementation.days(f.spot, f.days.from, f.days.to, { key, fetch: down }), null);
  });
}
