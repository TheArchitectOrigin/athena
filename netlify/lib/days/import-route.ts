/**
 * File imports, one route for every source with an importer (lib/capabilities/importer.ts; each source's parser is
 * sources/<id>/importer.ts, its server part its server module's `importer`). The app reads the file on the device and
 * sends only what Athena keeps, in batches of whole days.
 *
 *  - GET  /api/import                        { imports: { <format>: LastImport | null }, collection, source }: the
 *                                            file imports with a card in "Add an account", for Sources' "From files"
 *  - GET  /api/import/:source?account=<id>   { tz, today, collection, source, metric, last_import }: where the days
 *                                            go, and the owner's time zone and day, which the device reads the file in
 *  - POST /api/import/:source                { account?, part?, days, file, metrics? } (or ?account=<id>)
 *        part "days" (or none): a batch of days, written through each capability's own write (importer.ts)
 *        part "undo": archive what an import created ({ entries, watch_read })
 *        any other part the source names (Amazon's orders, media and finished)
 *
 * `account` is required for an import that runs against an account (Netflix, Goodreads, YouTube) and must be one of
 * that source's. `file` ({ items, days }) is the file's size as the device counted it, kept as the last import.
 * Every request is safe to repeat. Nothing here logs a value.
 */
import { AthenaInputError, getOwnerTimeZone } from "#lib/db";
import { DataBoxError } from "#lib/data-box";
import { zonedToday } from "#lib/dates";
import { getConnector, type Connector } from "#lib/connectors";
import { ImportInputError } from "#lib/capabilities/importer";
import type { SourceManifest } from "#lib/sources/types";
import { SOURCE_MANIFESTS } from "#sources/index";
import { SOURCE_SERVERS } from "#sources/server";
import { lastImport, rememberImport } from "../connectors/day-import";
import { importProvenance, importTarget, undoImport, writeImport, type ImportCtx, type ImportServer } from "./importer";

type Json = (data: unknown, status?: number) => Response;

/** A source's import: its manifest and server part, or undefined when it has none. */
export function importOf(source: string): { manifest: SourceManifest; server: ImportServer } | undefined {
  const manifest = SOURCE_MANIFESTS.find((m) => m.id === source && m.importer);
  const server = manifest && SOURCE_SERVERS.find((s) => s.id === manifest.id)?.importer;
  return manifest && server ? { manifest, server } : undefined;
}

/** Where an import's last-import note is kept: the account's id for an attached import, else `file-<format>`. */
export const memoOf = (m: SourceManifest, account?: Pick<Connector, "id">) => (account ? account.id : `file-${m.importer!.format}`);

async function body(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > 1_000_000) throw new AthenaInputError("That's too much for one request");
  try {
    const v = text ? JSON.parse(text) : {};
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    throw new AthenaInputError("Send JSON");
  }
}

/** The account an attached import runs against: one of this source's. Undefined for a file-only import. */
async function accountFor(m: SourceManifest, raw: unknown): Promise<Connector | undefined | null> {
  if (m.importer?.attach !== "account") return undefined;
  if (typeof raw !== "string" || !raw) throw new AthenaInputError("account: the account this import is for");
  const c = await getConnector(raw);
  return c && c.provider === m.id ? c : null;
}

/** Handles /api/import…; null for anything else. */
export async function handleImportRoute(req: Request, url: URL, segments: string[], json: Json): Promise<Response | null> {
  const [, first, source] = segments;
  if (first !== "import" || segments.length > 3) return null;
  try {
    if (segments.length === 2) {
      if (req.method !== "GET") return json({ error: "Method not allowed" }, 405);
      const target = await importTarget();
      const imports: Record<string, unknown> = {};
      for (const m of SOURCE_MANIFESTS) if (m.importer?.card && importOf(m.id)) imports[m.importer.format] = await lastImport(memoOf(m));
      return json({ imports, collection: target.collection, source: target.source });
    }
    const found = importOf(source);
    if (!found) return json({ error: "Not found" }, 404);
    const { manifest, server } = found;
    const b = req.method === "POST" ? await body(req) : {};
    const account = await accountFor(manifest, (req.method === "POST" ? b.account : undefined) ?? url.searchParams.get("account"));
    if (account === null) return json({ error: "Not found" }, 404);
    const target = await (server.target ? server.target(account) : importTarget());
    const ctx: ImportCtx = { manifest, target, account, provenance: importProvenance({ manifest, account }) };
    const memo = memoOf(manifest, account);

    if (req.method === "GET") {
      const tz = target.tz || (await getOwnerTimeZone());
      return json({ tz, today: zonedToday(new Date(), tz), collection: target.collection, source: target.source, metric: target.metric, last_import: await lastImport(memo) });
    }
    if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

    const part = b.part ?? "days";
    if (part === "undo") return json(await (server.undo ?? undoImport)(b, ctx));
    if (typeof part === "string" && part !== "days" && Object.hasOwn(server.parts ?? {}, part)) {
      const r = await server.parts![part](b, ctx);
      await rememberImport(memo, b.file);
      return json(r);
    }
    if (part !== "days") throw new AthenaInputError(`part: days, undo${Object.keys(server.parts ?? {}).map((p) => `, ${p}`).join("")}`);
    const days = server.importer.read(b.days);
    const r = server.write ? await server.write(days, ctx, b) : await writeImport(server, days, ctx);
    await server.remember?.(days, ctx);
    await rememberImport(memo, b.file);
    return json(r);
  } catch (error) {
    if (error instanceof AthenaInputError || error instanceof ImportInputError) return json({ error: error.message }, error.status ?? 400);
    if (error instanceof DataBoxError) return json({ error: "Athena can't open or save this right now: its encryption key isn't set here." }, 503);
    throw error;
  }
}
