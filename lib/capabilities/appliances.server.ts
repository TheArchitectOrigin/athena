/**
 * The appliances capability's server half: from here on every source whose connections provide `appliances` must
 * hand defineServer an AppliancesImplementation (below), and a source that doesn't provide it
 * can't. Types only; the driver is syncAppliances (netlify/lib/home/appliance-sync.ts).
 */
import type { Connector, ConnectorSecrets } from "../connectors";
import type { ApplianceSnapshot } from "./appliances";

export interface AppliancesImplementation {
  /**
   * Every appliance on the account at this look, in the neutral words. An appliance that can't be read just now comes
   * back without a state. A refused read throws (LifeApiError: 429 to slow down, `owner` to sign in again).
   */
  read(connector: Pick<Connector, "id" | "url" | "provider">, secrets: ConnectorSecrets): Promise<ApplianceSnapshot[]>;
}


declare module "../../netlify/lib/sources" {
  interface CapabilityImplementations {
    appliances: AppliancesImplementation;
  }
}

