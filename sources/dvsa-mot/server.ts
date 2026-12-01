// DVSA's adapter, shared with DVLA's (netlify/lib/connectors/car-direct.ts): it checks the client; the car sync reads.
import { defineServer } from "../../netlify/lib/sources";
import { carAdapter } from "../../netlify/lib/connectors/car-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: carAdapter });
