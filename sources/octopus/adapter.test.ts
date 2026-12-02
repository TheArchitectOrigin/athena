// Run: npx tsx --test sources/octopus/adapter.test.ts
// Octopus through the energy contract kit (lib/capabilities/energy.test-kit.ts), with fetch stubbed and made-up
// fixtures (netlify/lib/connectors/fixtures/life-recorded.ts). The adapter's own tests are in life-direct.test.ts and
// octopus-tariffs.test.ts.
import { afterEach, beforeEach } from "node:test";
import { energyContract } from "../../lib/capabilities/energy.test-kit";
import { octopusAddress } from "../../lib/presets/octopus-meters";
import { lifeRetryWaits } from "../../netlify/lib/connectors/lifelog-b-http";
import * as F from "../../netlify/lib/connectors/fixtures/life-recorded";
import { octopusEnergy } from "./adapter";
import manifest from "./manifest";

const url = octopusAddress(JSON.stringify({ electricity: { mpan: "1200012345678", serial: "21L1234567" }, gas: { mprn: "1234567890", serial: "G4A12345678", m3: true }, account: { number: "a-1234abcd" } }));
const page = (results: unknown[]) => ({ count: results.length, next: null, previous: null, results });
const ACCOUNT = {
  number: "A-1234ABCD",
  properties: [
    {
      moved_out_at: null,
      electricity_meter_points: [{ mpan: "1200012345678", is_export: false, agreements: [{ tariff_code: "E-1R-VAR-22-11-01-C", valid_from: "2025-01-01T00:00:00Z", valid_to: null }] }],
      gas_meter_points: [{ mprn: "1234567890", agreements: [{ tariff_code: "G-1R-VAR-22-11-01-C", valid_from: "2025-01-01T00:00:00Z", valid_to: null }] }],
    },
  ],
};

beforeEach(() => {
  lifeRetryWaits.ms = [1, 1];
});
afterEach(() => F.unstub());

energyContract("Octopus Energy", {
  manifest,
  implementation: octopusEnergy,
  tz: "UTC",
  connector: { id: "octopus1", provider: "octopus", url },
  secrets: { token: "sk_test_made_up" },
  today: "2026-11-07",
  fixtures: () =>
    F.stub((u) => {
      if (u.host !== "api.octopus.energy") return undefined;
      if (u.pathname.includes("/gas-meter-points/")) return { body: page(F.octopusDay("2026-11-06", () => 0.1)) };
      if (u.pathname.includes("/electricity-meter-points/")) return { body: page(F.octopusDay()) };
      if (u.pathname === "/v1/accounts/A-1234ABCD/") return { body: ACCOUNT };
      if (u.pathname.endsWith("-unit-rates/")) return { body: page([{ value_inc_vat: 24.5, valid_from: "2025-01-01T00:00:00Z", valid_to: null, payment_method: "DIRECT_DEBIT" }]) };
      if (u.pathname.endsWith("/standing-charges/")) return { body: page([{ value_inc_vat: 51.37, valid_from: "2025-01-01T00:00:00Z", valid_to: null, payment_method: "DIRECT_DEBIT" }]) };
      return { status: 404, body: F.OCTOPUS_NOT_FOUND };
    }),
  refused: () => F.stub((u) => (u.host === "api.octopus.energy" ? { status: 401, body: F.OCTOPUS_UNAUTH } : undefined)),
  // The fixture day: 0.05 kWh a half hour, 0.3 from 07:00 to 08:00, 0.6 from 18:00 to 22:00 → 7.3 kWh; gas 48 × 0.1 m³ in kWh.
  window: { after: "2026-11-06", before: "2026-11-07", days: { "2026-11-06": { kwh: 7.3, gas_kwh: 4.8 * ((1.02264 * 39.5) / 3.6) } } },
});
