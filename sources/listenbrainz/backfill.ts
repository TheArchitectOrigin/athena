// History on connect: listens, folded the way Last.fm's scrobbles are (netlify/lib/connectors/backfill-tools.ts).
import { listensBackfill, type ListensSpec } from "../../netlify/lib/connectors/backfill-tools";
import manifest from "./manifest";

export const LISTENBRAINZ_LISTENS: ListensSpec = { tool: "list_listens", source: manifest.id, label: manifest.label, limit: 100 };
export const listenbrainzBackfill = listensBackfill(LISTENBRAINZ_LISTENS);
