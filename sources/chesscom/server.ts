// Chess.com's adapter (sources/chesscom/adapter.ts).
// Its plays: the hourly check (lib/capabilities/plays.server.ts).
import { defineServer } from "../../netlify/lib/sources";
import { chesscomAdapter } from "./adapter";
import { chesscomRecent } from "../../netlify/lib/connectors/activity-recent";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: chesscomAdapter, capabilities: { plays: { recent: chesscomRecent } } });
