// Polar's adapter (netlify/lib/connectors/polar-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { polarAdapter } from "../../netlify/lib/connectors/polar-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: polarAdapter });
