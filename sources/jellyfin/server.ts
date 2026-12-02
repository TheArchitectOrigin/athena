// Jellyfin's adapter (./adapter.ts).
// Plays and Watch & read titles come from the same streams: the hourly check and the history load (lib/capabilities/plays.server.ts).
import { defineServer } from "../../netlify/lib/sources";
import { jellyfinAdapter } from "./adapter";
import { jellyfinRecent } from "./recent";
import { jellyfinBackfill } from "./backfill";
import manifest from "./manifest";

const streams = { recent: jellyfinRecent, backfill: jellyfinBackfill };

export default defineServer(manifest, { adapter: jellyfinAdapter, capabilities: { plays: streams, library: streams } });
