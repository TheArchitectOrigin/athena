// Run: npx tsx --test lib/capabilities/energy.test.ts
// The energy contract: resampling any meter to local half hours, prices in the tariff's currency, and the registry.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SOURCE_MANIFESTS } from "../../sources/index";
import { SOURCE_SERVERS } from "../../sources/server";
import { capabilityOf } from "../../netlify/lib/sources";
import { energyCapabilityProblems, M3_TO_KWH, resampleDays, tariffCurrency, toHalfHours, type EnergyMeter } from "./energy";
import { isHomeProvider, isSealedSync } from "./home";
import "./energy.server";

const meter = (over: Partial<EnergyMeter> = {}): EnergyMeter => ({ id: "m", fuel: "electricity", unit: "kWh", interval: 30, ...over });

test("a reading is spread over the half hours it covers", () => {
  assert.deepEqual(toHalfHours({ start: "2026-11-06T18:00:00Z", kwh: 1.2 }, 60), [
    { start: "2026-11-06T18:00:00.000Z", kwh: 0.6 },
    { start: "2026-11-06T18:30:00.000Z", kwh: 0.6 },
  ]);
  assert.deepEqual(toHalfHours({ start: "2026-11-06T18:15:00Z", kwh: 0.2 }, 15), [{ start: "2026-11-06T18:00:00.000Z", kwh: 0.2 }]);
  assert.deepEqual(toHalfHours({ start: "nope", kwh: 1 }, 30), []);
});

test("hourly and 15-minute meters become the same 48 half hours as a half-hourly one", () => {
  const hourly = Array.from({ length: 24 }, (_, h) => ({ start: `2026-11-06T${String(h).padStart(2, "0")}:00:00Z`, kwh: h >= 18 && h < 22 ? 1.2 : 0.1 }));
  const quarter = hourly.flatMap((r) => [0, 15, 30, 45].map((m) => ({ start: r.start.replace(":00:00Z", `:${String(m).padStart(2, "0")}:00Z`), kwh: r.kwh / 4 })));
  const a = resampleDays([{ meter: meter({ interval: 60 }), readings: hourly }], "UTC").get("2026-11-06")!;
  const b = resampleDays([{ meter: meter({ interval: 15 }), readings: quarter }], "UTC").get("2026-11-06")!;
  assert.equal(a.kwh, 6.8);
  assert.deepEqual(a.half_hours, b.half_hours);
  assert.equal(a.half_hours![36], 0.6);
  // In Oslo (UTC+1 in November) the evening moves an hour later.
  assert.equal(resampleDays([{ meter: meter({ interval: 60 }), readings: hourly }], "Europe/Oslo").get("2026-11-06")!.half_hours![38], 0.6);
});

test("gas in m³ is turned into kWh; a daily meter has no half hours; export isn't counted", () => {
  const days = resampleDays(
    [
      { meter: meter({ id: "g", fuel: "gas", unit: "m3" }), readings: [{ start: "2026-11-06T12:00:00Z", kwh: 2 }] },
      { meter: meter({ id: "d", interval: 1440 }), readings: [{ start: "2026-11-06T00:00:00Z", kwh: 9.5 }] },
      { meter: meter({ id: "x", fuel: "export" }), readings: [{ start: "2026-11-06T12:00:00Z", kwh: 3 }] },
    ],
    "UTC",
  );
  const d = days.get("2026-11-06")!;
  assert.equal(d.gas_kwh, Math.round(2 * M3_TO_KWH * 1000) / 1000);
  assert.equal(d.kwh, 9.5);
  assert.equal(d.half_hours, undefined);
});

test("a manifest says which fuels and how often", () => {
  assert.deepEqual(energyCapabilityProblems({ fuels: ["electricity"], interval: "60m" }), []);
  assert.match(energyCapabilityProblems({ fuels: ["water"], interval: "30m" }).join(), /fuels/);
  assert.match(energyCapabilityProblems({ fuels: ["gas"], interval: "5m" }).join(), /interval/);
  assert.equal(tariffCurrency({ currency: "SEK" }), "SEK");
  assert.equal(tariffCurrency({ currency: undefined as unknown as string }), "GBP", "a store sealed before currency was kept came from Octopus");
});

test("every energy source in the registry implements energy, and is read by Athena itself", () => {
  const ids = SOURCE_MANIFESTS.filter((m) => m.connections.some((c) => (c.provides as readonly string[]).includes("energy"))).map((m) => m.id);
  assert.ok(ids.length);
  for (const id of ids) {
    assert.deepEqual(energyCapabilityProblems(SOURCE_MANIFESTS.find((m) => m.id === id)!.capabilities.energy), [], id);
    assert.ok(capabilityOf(SOURCE_SERVERS.find((s) => s.id === id), "energy"), `${id}: sources/${id}/server.ts implements energy`);
    assert.ok(isSealedSync(id) && isHomeProvider(id));
  }
  for (const s of SOURCE_SERVERS) if (capabilityOf(s, "energy")) assert.ok(ids.includes(s.id), `${s.id} implements energy without providing it`);
});
