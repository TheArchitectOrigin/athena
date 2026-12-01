// Eventbrite's adapter (netlify/lib/connectors/eventbrite-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { eventbriteAdapter } from "../../netlify/lib/connectors/eventbrite-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: eventbriteAdapter });
