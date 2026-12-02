// Readwise's adapter (sources/readwise/adapter.ts).
// Its plays: the hourly check (lib/capabilities/plays.server.ts).
import { defineServer } from "../../netlify/lib/sources";
import { readwiseAdapter } from "./adapter";
import { readwiseRecent } from "../../netlify/lib/connectors/activity-recent";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: readwiseAdapter, capabilities: { plays: { recent: readwiseRecent } } });
