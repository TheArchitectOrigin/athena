// Todoist's adapter (netlify/lib/connectors/todoist-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { todoistAdapter } from "../../netlify/lib/connectors/todoist-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: todoistAdapter });
