// Habitify's adapter, read-only (netlify/lib/connectors/habitify-direct.ts).
// Its habits come from the hourly check (lib/capabilities/habits.ts).
import { defineServer } from "../../netlify/lib/sources";
import { habitifyAdapter } from "../../netlify/lib/connectors/habitify-direct";
import { habitifyRecent } from "../../netlify/lib/connectors/activity-recent";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: habitifyAdapter, capabilities: { habits: { recent: habitifyRecent } } });
