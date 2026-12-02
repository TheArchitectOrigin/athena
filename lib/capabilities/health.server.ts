/**
 * The health capability's server half: from here on every source whose connections provide `health` must hand
 * defineServer a HealthImplementation (lib/capabilities/health.ts), and a source that doesn't provide it can't.
 * Types only; the driver is healthRecent (netlify/lib/connectors/activity-recent.ts).
 */
import type { HealthImplementation } from "./health";

declare module "../../netlify/lib/sources" {
  interface CapabilityImplementations {
    health: HealthImplementation;
  }
}

export type { HealthImplementation };
