/**
 * The `documents` capability: sending a note out as a doc or page in the owner's own account, sending it again to
 * update it, and undoing what Athena made. Pure: types, the words the app shows, validators, the write tools, and the
 * registry's view of which sources provide it. The server half (what a source implements) is documents.server.ts; the
 * contract test every provider runs is documents.test-kit.ts.
 *
 * A source that provides `documents` says in its manifest (`capabilities.documents`) what it makes and how the app
 * words it (DocumentsInfo). Athena keeps every doc and page it made in document_exports (lib/documents.ts), and that
 * list is the only thing a source may change later: create makes one, replace rewrites one Athena made, undo takes one
 * Athena made away (Drive's trash, Notion's "Removed by Athena" page). Nothing else in the account is touched, and
 * Athena never sends or shares.
 *
 * Providers: Google Docs (its own API, drive.file) and Notion (its MCP server, under a page the owner picks).
 */
import { SOURCE_MANIFESTS } from "../../sources/index";

/** What a manifest says under `capabilities.documents`. Every string is shown to the owner. */
export interface DocumentsInfo {
  /** What one is called: "doc", "page". */
  noun: "doc" | "page";
  /** New ones go under a page the owner picks first ("Let Athena create pages"). */
  needsParent?: boolean;
  /** The button on a sent note's strip: "Open in Docs". */
  openIn: string;
  /** Where a new one goes, after "New doc ": "in your Athena folder". With needsParent, "under {parent}". */
  where: string;
  /** The strip's line once undone: "Undone · in Drive's trash". */
  undone: string;
  /** The toast after Undo: "Doc moved to Drive's trash". */
  undoneToast: string;
  /** What to do when there's no account to send to: "Add Google Docs in Sources first". */
  setup: string;
  /** A link to a made doc from its id, "{id}" replaced: for a record whose link the service didn't give. */
  link: string;
}

/** A provider that can take a note, as the app and the server list them. */
export interface DocumentsProvider extends DocumentsInfo {
  id: string;
  /** "Google Docs", "Notion": the manifest's label. */
  label: string;
}

const KEYS = ["noun", "openIn", "where", "undone", "undoneToast", "setup", "link"] as const;

/** Null when a manifest's `capabilities.documents` is a valid DocumentsInfo, else why not. */
export function documentsInfoProblem(info: unknown): string | null {
  if (!info || typeof info !== "object") return "capabilities.documents is missing";
  const o = info as Record<string, unknown>;
  for (const k of KEYS) if (typeof o[k] !== "string" || !(o[k] as string).trim()) return `${k} is missing`;
  if (o.noun !== "doc" && o.noun !== "page") return "noun is doc or page";
  if (o.needsParent !== undefined && typeof o.needsParent !== "boolean") return "needsParent is true or false";
  if (o.needsParent && !(o.where as string).includes("{parent}")) return "where names the {parent} new ones go under";
  if (!/^https:\/\/[^\s]+\{id\}/.test(o.link as string)) return "link is an https address with {id}";
  for (const k of KEYS) if (/\s$|^\s|\.$/.test(o[k] as string) && k !== "link") return `${k} has no trailing space or full stop`;
  return null;
}

/** Every source that provides `documents`, in the order the app lists them (by name). From the registry. */
export function documentsProviders(): DocumentsProvider[] {
  return SOURCE_MANIFESTS.flatMap((m) => {
    const info = m.capabilities.documents as DocumentsInfo | undefined;
    if (!info || documentsInfoProblem(info) || !m.connections.some((c) => (c.provides as readonly string[]).includes("documents"))) return [];
    return [{ ...info, id: m.id, label: m.label }];
  }).sort((a, b) => a.label.localeCompare(b.label));
}

/** One provider, or undefined when it doesn't provide `documents`. */
export function documentsProvider(id: string): DocumentsProvider | undefined {
  return documentsProviders().find((p) => p.id === id);
}

export function isDocumentProvider(v: unknown): v is string {
  return typeof v === "string" && !!documentsProvider(v);
}

/** "Google Docs": a provider's name for receipts, or its id when it's unknown. */
export function documentsName(id: string): string {
  return documentsProvider(id)?.label ?? id;
}

/** "in your Athena folder", "under Projects". */
export function documentsWhere(p: DocumentsInfo, parent?: string): string {
  return p.where.replace("{parent}", parent || "the page you picked");
}

/** A made doc's link from its id, when the service didn't give one. */
export function documentsLink(p: Pick<DocumentsInfo, "link">, id: string): string {
  return p.link.replace("{id}", encodeURIComponent(id));
}

// ---------- Writes ----------

/** The Notion tools Athena writes with, and nothing else (notionWriteProblem, lib/documents-rules.ts). */
export const NOTION_CREATE_TOOL = "notion-create-pages";
export const NOTION_UPDATE_TOOL = "notion-update-page";
/** Undo only: move a page Athena made under its own "Removed by Athena" page. */
export const NOTION_MOVE_TOOL = "notion-move-pages";

/**
 * Every MCP tool `documents` may call to write. Closed: a manifest can't add one. The write map
 * (lib/capabilities/writes.ts) reads it, with the owner's switch: a needsParent account writes only once the owner has
 * picked a parent ("Let Athena create pages"). Google Docs writes through its own API (googleDocsRequestProblem), not
 * MCP, so it has no tool here.
 */
export const DOCUMENTS_WRITE_TOOLS: readonly string[] = [NOTION_CREATE_TOOL, NOTION_UPDATE_TOOL, NOTION_MOVE_TOOL];
/** The owner's switch for `documents` writes: connectors.write_parent_id set (lib/documents.ts setParent). */
export const DOCUMENTS_WRITE_SWITCH = "write_parent";
