// Letterboxd's adapter (netlify/lib/connectors/feeds-letterboxd.ts).
// Plays and Watch & read titles come from the same streams: the hourly check and the history load (lib/capabilities/plays.server.ts).
import { defineServer } from "../../netlify/lib/sources";
import { letterboxdAdapter } from "../../netlify/lib/connectors/feeds-letterboxd";
import { letterboxdRecent } from "../../netlify/lib/connectors/media-recent";
import { letterboxdBackfill } from "../../netlify/lib/connectors/backfill-tools";
import manifest from "./manifest";

const streams = { recent: letterboxdRecent, backfill: letterboxdBackfill };

export default defineServer(manifest, { adapter: letterboxdAdapter, capabilities: { plays: streams, library: streams } });
