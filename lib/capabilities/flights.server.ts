/**
 * The flights capability's server half: from here on every source whose connections provide `flights` must hand
 * defineServer a FlightsImplementation (lib/capabilities/flights.ts), and a source that doesn't provide it can't.
 * Types only; the driver is netlify/lib/live-flights.ts.
 */
import type { FlightsImplementation } from "./flights";

declare module "../../netlify/lib/sources" {
  interface CapabilityImplementations {
    flights: FlightsImplementation;
  }
}

export type { FlightsImplementation };
