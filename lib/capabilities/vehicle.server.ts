/**
 * The vehicle capability's server half: from here on every source whose connections provide `vehicle` must hand
 * defineServer a VehicleImplementation (lib/capabilities/vehicle.ts), and a source that doesn't provide it can't.
 * Types only; the driver is vehicleRegisters (netlify/lib/car-api.ts).
 */
import type { VehicleImplementation } from "./vehicle";

declare module "../../netlify/lib/sources" {
  interface CapabilityImplementations {
    vehicle: VehicleImplementation;
  }
}

export type { DueStatus, VehicleDue, VehicleImplementation, VehicleLookup, VehicleNote, VehicleRecord, VehicleTest } from "./vehicle";
