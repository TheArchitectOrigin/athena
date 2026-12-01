// Fastmail's adapter (netlify/lib/connectors/fastmail-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { fastmailAdapter } from "../../netlify/lib/connectors/fastmail-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: fastmailAdapter });
