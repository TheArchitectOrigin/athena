// DVSA MOT history: the account's check (sources/_shared/uk-car/adapter.ts) and the vehicle capability (./api.ts).
import { defineServer } from "../../netlify/lib/sources";
import { vehicleImplementation } from "../../lib/capabilities/vehicle";
import { ukCarAdapter } from "../_shared/uk-car/adapter";
import { checkDvsaKey, dvsaVehicle } from "./api";
import manifest from "./manifest";

export default defineServer(manifest, {
  adapter: ukCarAdapter({ provider: manifest.id, website: "https://documentation.history.mot.api.gov.uk", check: (s) => checkDvsaKey(s) }),
  capabilities: { vehicle: vehicleImplementation(dvsaVehicle()) },
});
