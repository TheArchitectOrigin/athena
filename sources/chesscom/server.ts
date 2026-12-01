// Chess.com's adapter (netlify/lib/connectors/chesscom-direct.ts).
// Its plays: the hourly check (lib/capabilities/plays.server.ts).
import { defineServer } from "../../netlify/lib/sources";
import { chesscomAdapter } from "../../netlify/lib/connectors/chesscom-direct";
import { chesscomRecent } from "../../netlify/lib/connectors/activity-recent";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: chesscomAdapter, capabilities: { plays: { recent: chesscomRecent } } });
