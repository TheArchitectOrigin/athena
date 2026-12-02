// Notion's request rules: the gate every Notion write passes (notionWriteProblem), create a page under the parent the
// owner chose, add to a page Athena made, or (Undo) move one under "Removed by Athena". Nothing else, whatever the
// server offers. The documents write gate (netlify/lib/connectors/mcp-client.ts callDocumentsWrite) runs it, through
// this source's `documents` (server.ts writeProblem). Pure, so it's all unit-tested (rules.test.ts).
import { keysIn } from "../../lib/documents-rules";
import type { DocumentsWriteRules } from "../../lib/capabilities/documents.server";
import { NOTION_CREATE_TOOL, NOTION_MOVE_TOOL, NOTION_WRITE_TOOLS } from "./tools";


/** The page Undo moves pages under, made by Athena under the chosen parent the first time it's needed. */
export const REMOVED_PAGE_TITLE = "Removed by Athena";
/** What an update to a page Athena made may do: add to it, rewrite what Athena wrote, or retitle it. */
const UPDATE_COMMANDS = new Set(["insert_content_after", "replace_content", "update_properties"]);

/** A Notion id with or without dashes, or a notion.so link ending in one: the 32 hex digits, lower case. */
export function notionId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const m = /([0-9a-f]{8})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{12})(?:[?#][^\s]*)?$/i.exec(value.trim());
  return m ? m.slice(1).join("").toLowerCase() : null;
}

const onlyTitle = (props: unknown) => props === undefined || (keysIn(props, ["title"]) && typeof (props as { title: unknown }).title === "string");

/**
 * Null when this Notion call is allowed, else why not. A new page must go
 * straight under the parent the owner picked; an update must be to a page
 * Athena made (`own`), with one of three commands; a move (Undo) must take
 * pages Athena made and put them under Athena's own "Removed by Athena"
 * page (`removedId`). There's no duplicate, delete or database tool at all.
 */
export function notionWriteProblem(name: string, args: unknown, rules: DocumentsWriteRules): string | null {
  if (!NOTION_WRITE_TOOLS.includes(name)) return `Athena doesn't call ${name} in Notion`;
  if (!rules.parentId) return "Pick a parent page in Notion first";
  const mine = (v: unknown) => {
    const id = notionId(v);
    return !!id && [...rules.own].some((o) => notionId(o) === id);
  };
  if (name === NOTION_MOVE_TOOL) {
    const a = args as { page_or_database_ids?: unknown; new_parent?: unknown };
    if (!keysIn(a, ["page_or_database_ids", "new_parent"])) return "not a move Athena makes";
    const ids = a.page_or_database_ids;
    if (!Array.isArray(ids) || ids.length !== 1 || !mine(ids[0])) return "Athena only moves pages it made";
    if (!rules.removedId || !mine(rules.removedId) || notionId(ids[0]) === notionId(rules.removedId)) return "pages only move under Removed by Athena";
    const p = a.new_parent as { page_id?: unknown; type?: unknown };
    if (!keysIn(p, ["page_id", "type"]) || (p.type !== undefined && p.type !== "page_id") || notionId(p.page_id) !== notionId(rules.removedId)) return "pages only move under Removed by Athena";
    return null;
  }
  if (name === NOTION_CREATE_TOOL) {
    const a = args as { parent?: unknown; pages?: unknown };
    if (!keysIn(a, ["parent", "pages"])) return "a new page has a parent and its content, nothing else";
    if (!keysIn(a.parent, ["page_id"]) || notionId((a.parent as { page_id?: unknown }).page_id) !== notionId(rules.parentId)) return "new pages go under the page you picked";
    if (!Array.isArray(a.pages) || a.pages.length !== 1) return "one page at a time";
    const page = a.pages[0] as { properties?: unknown; content?: unknown };
    if (!keysIn(page, ["properties", "content"]) || !onlyTitle(page.properties) || (page.content !== undefined && typeof page.content !== "string")) return "a page is a title and Markdown";
    return null;
  }
  const a = args as { data?: unknown };
  if (!keysIn(a, ["data"])) return "not an update Athena makes";
  const d = a.data as { page_id?: unknown; command?: unknown; properties?: unknown; new_str?: unknown };
  if (!keysIn(d, ["page_id", "command", "properties", "new_str"])) return "not an update Athena makes";
  if (!mine(d.page_id)) return "Athena only changes pages it made";
  if (typeof d.command !== "string" || !UPDATE_COMMANDS.has(d.command)) return "only adding to a page Athena made";
  if (d.command === "update_properties" ? !onlyTitle(d.properties) || d.new_str !== undefined : d.properties !== undefined || typeof d.new_str !== "string") return "only the title or the text";
  return null;
}

/** The page a create call made, from the server's reply: its id and link. */
export function notionCreated(text: string): { id: string; url: string } | null {
  const url = /https:\/\/(?:www\.)?notion\.so\/[^\s"'<>)\]]*[0-9a-f]{32}/i.exec(text)?.[0];
  const id = notionId(url ?? "") ?? notionId(/"id"\s*:\s*"([^"]+)"/.exec(text)?.[1] ?? "");
  if (!id) return null;
  return { id, url: url ?? `https://www.notion.so/${id}` };
}

/** Only ever link to notion.so. */
export function notionLink(url: unknown, id: string): string {
  if (typeof url === "string" && /^https:\/\/(?:www\.)?notion\.so\//i.test(url) && notionId(url) === notionId(id)) return url;
  return `https://www.notion.so/${notionId(id) ?? ""}`;
}
