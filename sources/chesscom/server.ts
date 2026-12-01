// Chess.com's adapter (netlify/lib/connectors/chesscom-direct.ts).
import { defineServer } from "../../netlify/lib/sources";
import { chesscomAdapter } from "../../netlify/lib/connectors/chesscom-direct";
import manifest from "./manifest";

export default defineServer(manifest, { adapter: chesscomAdapter });
