// Run: npx tsx --test sources/home-connect/appliances.test.ts
// Home Connect through the appliances contract kit (lib/capabilities/appliances.test-kit.ts), with fetch stubbed and
// made-up appliances. The adapter's own tests are in ./adapter.test.ts.
import { afterEach } from "node:test";
import type { ConnectorSecrets } from "../../lib/connectors";
import { appliancesContract } from "../../lib/capabilities/appliances.test-kit";
import { homeConnectAppliances } from "./adapter";
import manifest from "./manifest";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const op = (word: string) => ({ data: { status: [{ key: "BSH.Common.Status.OperationState", value: `BSH.Common.EnumType.OperationState.${word}` }, { key: "BSH.Common.Status.DoorState", value: "BSH.Common.EnumType.DoorState.Closed" }] } });
// Made-up appliances: one running, one waiting to start, one with a fault, one offline.
const LIST = {
  data: {
    homeappliances: [
      { haId: "BOSCH-DW-0001", name: "Dishwasher", type: "Dishwasher", brand: "Bosch", connected: true },
      { haId: "SIEMENS-WM-0002", name: "", type: "Washer", brand: "Siemens", connected: true },
      { haId: "NEFF-OV-0003", name: "Oven", type: "Oven", brand: "Neff", connected: true },
      { haId: "BOSCH-DR-0004", name: "", type: "Dryer", brand: "Bosch", connected: false },
    ],
  },
};

appliancesContract("Home Connect", {
  manifest,
  implementation: homeConnectAppliances,
  connector: { id: "hc1", provider: "home-connect", url: manifest.url },
  secrets: (): ConnectorSecrets => ({ ownClient: { client_id: "made-up-client", client_secret: "made-up-secret" }, tokens: { access_token: "hc_access_1", refresh_token: "hc_refresh_1", expires_in: 86_400, obtained_at: Date.now() } }),
  fixtures() {
    globalThis.fetch = (async (input: string | URL) => {
      const p = new URL(String(input)).pathname;
      if (p === "/api/homeappliances") return json(LIST);
      if (p === "/api/homeappliances/BOSCH-DW-0001/status") return json(op("Run"));
      if (p === "/api/homeappliances/BOSCH-DW-0001/programs/active") return json({ data: { key: "Dishcare.Dishwasher.Program.Eco50", options: [{ key: "BSH.Common.Option.RemainingProgramTime", value: 3600, unit: "seconds" }] } });
      if (p === "/api/homeappliances/SIEMENS-WM-0002/status") return json(op("DelayedStart"));
      if (p === "/api/homeappliances/NEFF-OV-0003/status") return json(op("Error"));
      return json({ error: { key: "SDK.Error.NotFound" } }, 404);
    }) as typeof fetch;
  },
  refused() {
    globalThis.fetch = (async () => json({ error: { key: "invalid_token" } }, 401)) as typeof fetch;
  },
  expect: [
    { id: "BOSCH-DW-0001", state: "running", program: { key: "Dishcare.Dishwasher.Program.Eco50" }, remaining_s: 3600 },
    { id: "SIEMENS-WM-0002", state: "idle", detail: "delayed" },
    { id: "NEFF-OV-0003", state: "idle", detail: "fault" },
    { id: "BOSCH-DR-0004", connected: false },
  ],
});
