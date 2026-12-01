// Outlook Calendar's adapter (netlify/lib/connectors/microsoft-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { microsoftAdapter } from "../../netlify/lib/connectors/microsoft-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: microsoftAdapter });
