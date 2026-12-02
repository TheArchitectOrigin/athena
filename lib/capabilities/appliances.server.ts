/**
 * The appliances capability's server half: from here on every source whose connections provide `appliances` must
 * hand defineServer an AppliancesImplementation (lib/capabilities/appliances.ts), and a source that doesn't provide it
 * can't. Types only; the driver is syncAppliances (netlify/lib/home/appliance-sync.ts).
 */
import type { AppliancesImplementation } from "./appliances";

declare module "../../netlify/lib/sources" {
  interface CapabilityImplementations {
    appliances: AppliancesImplementation;
  }
}

export type { AppliancesImplementation };
