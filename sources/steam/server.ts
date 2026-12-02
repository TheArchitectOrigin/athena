// Steam's adapter (./adapter.ts).
// Its plays: the hourly check (lib/capabilities/plays.server.ts).
import { defineServer } from "../../netlify/lib/sources";
import { steamAdapter } from "./adapter";
import { steamRecent } from "./recent";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: steamAdapter, capabilities: { plays: { recent: steamRecent } } });
