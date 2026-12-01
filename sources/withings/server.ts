// Withings's adapter (netlify/lib/connectors/withings-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { withingsAdapter } from "../../netlify/lib/connectors/withings-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: withingsAdapter });
