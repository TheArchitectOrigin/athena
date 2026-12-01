// TripIt's adapter (netlify/lib/connectors/tripit-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { tripitAdapter } from "../../netlify/lib/connectors/tripit-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: tripitAdapter });
