// Todoist's adapter (sources/todoist/adapter.ts).
// Its habits come from the hourly check (lib/capabilities/habits.ts).
import { defineServer } from "../../netlify/lib/sources";
import { todoistAdapter } from "./adapter";
import { todoistRecent } from "../../netlify/lib/connectors/activity-recent";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: todoistAdapter, capabilities: { habits: { recent: todoistRecent } } });
