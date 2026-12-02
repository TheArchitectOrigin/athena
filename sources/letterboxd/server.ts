// Letterboxd's adapter (./adapter.ts).
// Plays and Watch & read titles come from the same streams: the hourly check and the history load (lib/capabilities/plays.server.ts).
import { defineServer } from "../../netlify/lib/sources";
import { letterboxdAdapter } from "./adapter";
import { letterboxdRecent } from "./recent";
import { letterboxdBackfill } from "./backfill";
import manifest from "./manifest";

const streams = { recent: letterboxdRecent, backfill: letterboxdBackfill };

export default defineServer(manifest, { adapter: letterboxdAdapter, capabilities: { plays: streams, library: streams } });
