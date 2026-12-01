// Whoop's adapter (netlify/lib/connectors/whoop-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { whoopAdapter } from "../../netlify/lib/connectors/whoop-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: whoopAdapter });
