// DVLA: the account's key check (sources/_shared/uk-car/adapter.ts) and the vehicle capability (./api.ts).
import { defineServer } from "../../netlify/lib/sources";
import { vehicleImplementation } from "../../lib/capabilities/vehicle";
import { ukCarAdapter } from "../_shared/uk-car/adapter";
import { checkDvlaKey, dvlaVehicle } from "./api";
import manifest from "./manifest";

export default defineServer(manifest, {
  adapter: ukCarAdapter({ provider: manifest.id, website: "https://developer-portal.driver-vehicle-licensing.api.gov.uk", check: (s) => checkDvlaKey(s) }),
  capabilities: { vehicle: vehicleImplementation(dvlaVehicle()) },
});
