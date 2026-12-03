// Notion's `documents`: a new page under the page the owner picked ("Let Athena create pages"), rewritten when the note
// is sent again, and on Undo moved under Athena's own "Removed by Athena" page (Notion's MCP server has no way to
// archive one). Every write goes through callDocumentsWrite (netlify/lib/connectors/mcp-client.ts), which refuses
// anything notionWriteProblem (./rules.ts) doesn't allow: only the three tools, only under the chosen parent, only
// pages Athena made. No adapter: Notion is reached only through MCP.
import type { DocumentsContext, DocumentsSource } from "#lib/capabilities/documents.server";
import { NOTION_CREATE_TOOL, NOTION_MOVE_TOOL, NOTION_UPDATE_TOOL } from "./tools";
import { notionCreated, notionId, notionLink, notionWriteProblem, REMOVED_PAGE_TITLE } from "./rules";
import { AthenaInputError } from "#lib/db";
import { defineServer } from "#netlify/lib/sources";
import type { OpenConnector } from "#netlify/lib/connectors/mcp-client";
import { notesImportServer } from "#netlify/lib/notes-import";
import { sniffNotion } from "./importer";
import manifest from "./manifest";

/** The MCP client, loaded on first use: it reads the source registry, which lists this file. */
const client = () => import("#netlify/lib/connectors/mcp-client");

async function callNotionWrite(...args: Parameters<Awaited<ReturnType<typeof client>>["callDocumentsWrite"]>) {
  return (await client()).callDocumentsWrite(...args);
}

async function withNotion<T>(ctx: Pick<DocumentsContext, "connectorId" | "io">, fn: (open: OpenConnector) => Promise<T>): Promise<T> {
  const open = await ctx.io.open(ctx.connectorId);
  try {
    if (open.connector.provider !== manifest.id) throw new AthenaInputError("That isn't a Notion account");
    return await fn(open);
  } finally {
    await open.close();
  }
}

/** Refused before the account is even opened: a page Athena didn't make is never changed or moved. */
function onlyMine(ctx: Pick<DocumentsContext, "owned">, id: string): void {
  const n = notionId(id);
  if (!n || ![...ctx.owned].some((o) => notionId(o) === n)) throw new AthenaInputError("Athena won't do that in Notion: it only changes pages it made");
}

const failed = (what: string, text: string) => new AthenaInputError(`Notion couldn't ${what}: ${text.slice(0, 200)}`);

/** Pages in a notion-search reply: JSON where it is, links with titles otherwise. */
export function parseNotionSearch(text: string): Array<{ id: string; title: string; url: string }> {
  const out = new Map<string, { id: string; title: string; url: string }>();
  const visit = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(visit);
    else if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      const id = notionId(o.id) ?? notionId(o.url);
      const type = typeof o.type === "string" ? o.type : "page";
      if (id && typeof o.title === "string" && type === "page") out.set(id, { id, title: o.title.trim() || "Untitled", url: notionLink(o.url, id) });
      Object.values(o).forEach(visit);
    }
  };
  try {
    visit(JSON.parse(text));
  } catch {
    for (const m of text.matchAll(/(?:^|\n)\s*(?:[-*]\s*)?(?:Title:\s*)?([^\n]{1,120}?)\s*[\n(—-]+\s*(https:\/\/(?:www\.)?notion\.so\/[^\s)]+)/g)) {
      const id = notionId(m[2]);
      if (id) out.set(id, { id, title: m[1].replace(/^["']|["']$/g, "").trim() || "Untitled", url: notionLink(m[2], id) });
    }
  }
  return [...out.values()].slice(0, 20);
}

/** A new page under the parent, from the server's reply. */
async function makePage(open: OpenConnector, rules: { parentId: string | null; own: ReadonlySet<string> }, title: string, markdown: string): Promise<{ id: string; url: string }> {
  const r = await callNotionWrite(open, NOTION_CREATE_TOOL, { parent: { page_id: rules.parentId }, pages: [{ properties: { title: title.slice(0, 200) }, content: markdown }] }, rules);
  if (r.isError) throw failed(title === REMOVED_PAGE_TITLE ? "make the Removed by Athena page" : "make the page", r.text);
  const made = notionCreated(r.text);
  if (!made) throw failed("say which page it made", r.text);
  return { id: made.id, url: notionLink(made.url, made.id) };
}

export const notionDocuments: DocumentsSource = {
  create: async (ctx, input) => {
    if (!ctx.parent) throw new AthenaInputError("Pick a parent page in Notion first");
    return withNotion(ctx, (open) => makePage(open, { parentId: ctx.parent, own: new Set() }, input.title, input.markdown));
  },
  replace: async (ctx, input) => {
    onlyMine(ctx, input.id);
    return withNotion(ctx, async (open) => {
      const rules = { parentId: ctx.parent, own: ctx.owned };
      const title = await callNotionWrite(open, NOTION_UPDATE_TOOL, { data: { page_id: input.id, command: "update_properties", properties: { title: input.title.slice(0, 200) } } }, rules);
      if (title.isError) throw failed("rename the page", title.text);
      const body = await callNotionWrite(open, NOTION_UPDATE_TOOL, { data: { page_id: input.id, command: "replace_content", new_str: input.markdown } }, rules);
      if (body.isError) throw failed("update the page", body.text);
    });
  },
  undo: async (ctx, { id }) => {
    onlyMine(ctx, id);
    if (!ctx.parent) throw new AthenaInputError("Set “Let Athena create pages” to Ask me first or Allow again to undo this");
    return withNotion(ctx, async (open) => {
      const own = new Set(ctx.owned);
      let removed = ctx.folder;
      let folder: { id: string; title: string; url: string } | undefined;
      if (!removed) {
        // First Undo for this account: Athena's own page, under the parent the owner chose.
        const page = await makePage(open, { parentId: ctx.parent, own }, REMOVED_PAGE_TITLE, "Pages you undid in Athena. Delete them here when you're sure.");
        removed = page.id;
        folder = { id: page.id, title: REMOVED_PAGE_TITLE, url: page.url };
        own.add(removed);
        ctx.owned.add(removed);
      }
      const moved = await callNotionWrite(open, NOTION_MOVE_TOOL, { page_or_database_ids: [id], new_parent: { page_id: removed } }, { parentId: ctx.parent, own, removedId: removed });
      if (moved.isError) throw failed("move the page", moved.text);
      return folder ? { folder } : {};
    });
  },
  parents: (ctx, query) =>
    withNotion(ctx, async (open) => {
      // An ordinary read, under the account's own allowlist.
      if (!open.connector.allowed_tools.includes("notion-search")) throw new AthenaInputError("Allow notion-search for this account to pick a page");
      const r = await (await client()).callTool(open, "notion-search", { query: query.slice(0, 100) || "page" });
      if (r.isError) throw failed("search", r.text);
      return parseNotionSearch(r.text);
    }),
  parentId: (value) => notionId(value),
  writeProblem: notionWriteProblem,
};

// Its export, as notes (netlify/lib/notes-import.ts).
export default defineServer(manifest, { importer: notesImportServer(manifest.id, sniffNotion), capabilities: { documents: notionDocuments } });
