/**
 * The account side of DVLA and DVSA MOT history: no tools, since no collection or Claude reads them; the car sync
 * calls their lookups itself (lib/capabilities/vehicle.ts, netlify/lib/car-api.ts). Opening an account ("Check
 * connection", and when it's added) makes one call with a registration too short to be real, so the service checks
 * the key and nothing about the owner is sent. Each source builds its own from this, with its own check.
 */
import type { Connector, ConnectorSecrets } from "../../../lib/connectors";
import type { DirectAdapter } from "../../../netlify/lib/connectors/direct";
import { CarKeyError } from "./http";

const NOTHING = { text: "This account has nothing to read: Athena asks it itself for your car's dates.", isError: true };

export function ukCarAdapter(o: { provider: string; website: string; check: (secrets: ConnectorSecrets) => Promise<void> }): DirectAdapter {
  return {
    id: "car",
    handles: (c) => c.provider === o.provider && c.auth_type === "token",
    tools: () => [],
    serverInfo: () => ({ website_url: o.website }),
    async open(_connector: Connector, secrets: ConnectorSecrets) {
      await o.check(secrets);
      return { tools: [], call: async () => NOTHING };
    },
    accountProblem: (error) => error instanceof CarKeyError && error.owner,
    failure: (error) => (error instanceof CarKeyError ? { status: error.owner ? "needs_auth" : "error", detail: error.message } : null),
  };
}
