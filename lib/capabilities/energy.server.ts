/**
 * The energy capability's server half: from here on every source whose connections provide `energy` must hand
 * defineServer an EnergyImplementation (lib/capabilities/energy.ts), and a source that doesn't provide it can't.
 * Types only; the driver is syncMeter (netlify/lib/connectors/money-sync.ts).
 */
import type { EnergyImplementation } from "./energy";

declare module "../../netlify/lib/sources" {
  interface CapabilityImplementations {
    energy: EnergyImplementation;
  }
}

export type { EnergyImplementation };
