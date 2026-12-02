// Habitify's adapter, read-only (sources/habitify/adapter.ts).
// Its habits come from the hourly check (lib/capabilities/habits.ts).
import { defineServer } from "../../netlify/lib/sources";
import { habitifyAdapter } from "./adapter";
import { habitifyRecent } from "../../netlify/lib/connectors/activity-recent";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: habitifyAdapter, capabilities: { habits: { recent: habitifyRecent } } });
