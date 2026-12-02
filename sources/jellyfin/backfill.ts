// History on connect: the server's watch history (netlify/lib/connectors/backfill-tools.ts).
import { toolBackfill } from "../../netlify/lib/connectors/backfill-tools";
import { mediaServerRows } from "../_shared/media-server/rows";
import manifest from "./manifest";

export const jellyfinBackfill = toolBackfill([{ tool: "watch_history", args: { limit: 100 }, list: "items", map: mediaServerRows(manifest.id) }]);
