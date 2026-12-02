// History on connect: scrobbles, folded (netlify/lib/connectors/backfill-tools.ts).
import { listensBackfill, type ListensSpec } from "../../netlify/lib/connectors/backfill-tools";
import manifest from "./manifest";

export const LASTFM_LISTENS: ListensSpec = { tool: "list_scrobbles", source: manifest.id, label: manifest.label, limit: 200 };
export const lastfmBackfill = listensBackfill(LASTFM_LISTENS);
