// Todoist's adapter (netlify/lib/connectors/todoist-direct.ts).
// Its habits come from the hourly check (lib/capabilities/habits.ts).
import { defineServer } from "../../netlify/lib/sources";
import { todoistAdapter } from "../../netlify/lib/connectors/todoist-direct";
import { todoistRecent } from "../../netlify/lib/connectors/activity-recent";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: todoistAdapter, capabilities: { habits: { recent: todoistRecent } } });
