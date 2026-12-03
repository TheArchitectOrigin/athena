/**
 * Provenance in the API (lib/provenance-read.ts):
 *  - GET /api/sources/:id/provenance     what a source brought in: counts by kind, the newest items, paging
 *  - GET /api/connectors/:id/provenance  the same for one account
 *  - GET /api/provenance/:kind/:id       where one item came from, its source and account named (null when unknown)
 * Paging: ?kind=<kind> for one kind, ?before=<next> for the page after, ?limit= (default 20, at most 100).
 */
import { getConnector } from "#lib/connectors";
import { ITEM_KINDS, COUNTED_KINDS, itemProvenance, provenanceSummary, sourceByKey } from "#lib/provenance-read";

type Json = (data: unknown, status?: number) => Response;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function pageOpts(url: URL): { kind: string | null; before: string | null; limit: number } | null {
  const kind = url.searchParams.get("kind");
  if (kind && !COUNTED_KINDS.includes(kind)) return null;
  const limit = Number(url.searchParams.get("limit") ?? 20);
  return { kind, before: url.searchParams.get("before"), limit: Number.isFinite(limit) ? limit : 20 };
}

/** True when the path is one of the routes above. */
export function isProvenanceRoute(segments: string[]): boolean {
  const [, first, , third] = segments;
  return segments.length === 4 && ((first === "sources" || first === "connectors") && third === "provenance" || first === "provenance");
}

export async function handleProvenanceRoutes(req: Request, url: URL, segments: string[], json: Json): Promise<Response | null> {
  if (!isProvenanceRoute(segments)) return null;
  if (req.method !== "GET") return json({ error: "Method not allowed" }, 405);
  const [, first, second, third] = segments;
  const id = decodeURIComponent(second);

  if (first === "provenance") {
    const itemId = decodeURIComponent(third);
    if (!ITEM_KINDS.includes(id) || !UUID.test(itemId)) return json({ error: "Not found" }, 404);
    return json({ kind: id, id: itemId, provenance: await itemProvenance(id, itemId) });
  }

  const opts = pageOpts(url);
  if (!opts) return json({ error: "Unknown kind" }, 400);

  if (first === "sources") {
    const source = sourceByKey(id);
    if (!source) return json({ error: "Not found" }, 404);
    return json({ source, ...(await provenanceSummary({ source_id: source.key }, opts)) });
  }

  if (!UUID.test(id)) return json({ error: "Not found" }, 404);
  const c = await getConnector(id);
  if (!c) return json({ error: "Not found" }, 404);
  return json({ account: { id: c.id, name: c.name, label: c.account_label, provider: c.provider }, ...(await provenanceSummary({ connector_id: c.id }, opts)) });
}
