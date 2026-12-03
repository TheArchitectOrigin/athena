/**
 * MCP: where things came from (lib/provenance-read.ts). One read-only tool, `where_from`, answers both ways round:
 * "what came from Monzo (or my work Gmail)?" with counts by kind and the newest items, and "where did this note come
 * from?" with its source, account and how it arrived. Items come back in the stored-content envelope: their titles
 * are content.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { Helpers } from "./results";
import { qRaw } from "#lib/db";
import { COUNTED_KINDS, ITEM_KINDS, findSource, itemProvenance, provenanceSummary } from "#lib/provenance-read";
import { provenanceText } from "#lib/provenance-words";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** An account by its id or its name, as Sources shows it ("Work Gmail"). */
async function findAccount(words: string): Promise<{ id: string; name: string; label: string; provider: string } | null> {
  const w = words.trim();
  const [c] = await qRaw<{ id: string; name: string; account_label: string; provider: string }>(
    UUID.test(w) ? `SELECT id::text, name, account_label, provider FROM connectors WHERE id = $1::uuid` : `SELECT id::text, name, account_label, provider FROM connectors WHERE lower(name) = lower($1) ORDER BY created_at LIMIT 1`,
    [w],
  );
  return c ? { id: c.id, name: c.name, label: c.account_label, provider: c.provider } : null;
}

export function registerProvenanceTools(server: McpServer, { ok, stored, fail, safe }: Helpers): void {
  server.tool(
    "where_from",
    "Where things in Athena came from. Give `source` (a source's name or id, e.g. 'Monzo', 'google-calendar') or `account` (an account's name or id, e.g. 'Work Gmail') " +
      "to see what it brought in: counts by kind and the newest items, paged with `before`. Or give `item_kind` and `item_id` to see where one item came from: " +
      "its source, the account and how it arrived (sync, import, email, ask, flow, recipe, manual, extension, share). Items made before Athena kept this say nothing (provenance: null). Read-only.",
    {
      source: z.string().max(80).optional().describe("A source's name or id: 'Monzo', 'google-calendar', 'google_calendar'"),
      account: z.string().max(200).optional().describe("An account's name as Sources shows it, or its id"),
      kind: z.enum(COUNTED_KINDS as [string, ...string[]]).optional().describe("Only items of this kind"),
      before: z.string().max(200).optional().describe("The `next` from the page before"),
      limit: z.number().int().positive().max(100).optional().describe("Items per page; defaults to 20"),
      item_kind: z.enum(ITEM_KINDS as [string, ...string[]]).optional().describe("With item_id: the item's kind (note, event, todo, watch, purchase, saved, day…)"),
      item_id: z.string().uuid().optional().describe("With item_kind: the item's id"),
    },
    safe(async ({ source, account, kind, before, limit, item_kind, item_id }) => {
      if (item_kind || item_id) {
        if (!item_kind || !item_id) return fail("Give both item_kind and item_id");
        const p = await itemProvenance(item_kind, item_id);
        return ok({ kind: item_kind, id: item_id, provenance: p, line: provenanceText(p) });
      }
      if (!!source === !!account) return fail("Give a source or an account (one of them), or item_kind and item_id");
      const opts = { kind: kind ?? null, before: before ?? null, limit };
      if (source) {
        const s = findSource(source);
        if (!s) return fail(`Athena has no source called "${source}"`);
        return stored(`what came from ${s.label}`, { source: s, ...(await provenanceSummary({ source_id: s.key }, opts)) });
      }
      const a = await findAccount(account!);
      if (!a) return fail(`There's no account called "${account}"`);
      return stored(`what came from ${a.name}`, { account: a, ...(await provenanceSummary({ connector_id: a.id }, opts)) });
    }),
  );
}
