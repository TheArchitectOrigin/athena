// Google Calendar's adapter (netlify/lib/connectors/google-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { googleAdapter } from "../../netlify/lib/connectors/google-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: googleAdapter });
