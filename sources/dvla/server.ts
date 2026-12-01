// DVLA's adapter, shared with DVSA's (netlify/lib/connectors/car-direct.ts): it checks the key; the car sync reads.
import { defineServer } from "../../netlify/lib/sources";
import { carAdapter } from "../../netlify/lib/connectors/car-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: carAdapter });
