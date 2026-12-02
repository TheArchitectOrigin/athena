/**
 * Every write Athena makes to an account, as a closed map: each write capability, the tools it may call and the
 * owner switch that allows them. Core code owns this list. A source's manifest can opt in to a write capability
 * here (its connection `provides` it, with the permission its switch asks for), but it can't add a write tool:
 * mcp-client.ts's callTool refuses any write tool an adapter offers that isn't in this map, and any tool here
 * on an account whose connection doesn't provide its capability.
 *
 * What stays the same whatever a source says:
 *  - Athena never sends (mcp-client.ts SENDS), whatever the route.
 *  - Each adapter checks the shape of a write request (isMovePatch, isDraftCreate, ETag-conditional PUT and
 *    DELETE), because draft and calendar permissions allow more than Athena uses.
 *  - Undo touches only what Athena made (calendar_creates, document_exports).
 *
 * lib/capabilities/writes.test.ts lists every (source, write tool) pair, so a change that adds a write shows there.
 */
import { SOURCE_MANIFESTS } from "../../sources/index";
import { connectionFor } from "../sources/types";
import { canDraft, DRAFT_TOOL } from "./mail";
import { DOCUMENTS_WRITE_TOOLS } from "./documents";
import { canMove, canRsvp, CREATE_TOOL, EVENTS_SWITCH, MOVE_TOOL, RSVP_SWITCH, RSVP_TOOL, UNDO_CREATE_TOOL } from "./calendar";

export type WriteCapabilityId = "mail.drafts" | "calendar.rsvp" | "calendar.write" | "documents";

type Account = { provider: string; scope: string; name: string };

export interface WriteCapability {
  /** The only tools this capability writes with. */
  tools: readonly string[];
  /** Only through Athena's own adapters, never an MCP server. */
  directOnly: boolean;
  /**
   * Written by callTool, behind the switch below. False for documents: those writes go through their own port
   * (netlify/lib/connectors/documents-port.ts: callNotionWrite and Google Docs' request gate), never callTool.
   */
  viaCallTool: boolean;
  /** The owner's switch, as the account page names it. */
  switchName: string;
  /** Is the switch on for this account? Set for the writes callTool owns; the documents port checks its own. */
  on?(c: Pick<Account, "provider" | "scope">): boolean;
  /** What callTool says when the switch is off. */
  off?(c: Account): string;
  /** What callTool says when a direct-only write is asked of an MCP server. */
  viaServer?(c: Account): string;
}

export const WRITE_CAPABILITIES: Readonly<Record<WriteCapabilityId, WriteCapability>> = {
  "mail.drafts": {
    tools: [DRAFT_TOOL],
    directOnly: false,
    viaCallTool: true,
    switchName: "Drafts",
    on: canDraft,
    off: (c) => `Drafts aren't turned on for ${c.name}`,
  },
  "calendar.rsvp": {
    tools: [RSVP_TOOL],
    directOnly: true,
    viaCallTool: true,
    switchName: RSVP_SWITCH,
    on: canRsvp,
    off: (c) => `“${RSVP_SWITCH}” isn't on for ${c.name}`,
    viaServer: (c) => `Athena can't answer invites through ${c.name}'s server`,
  },
  "calendar.write": {
    tools: [MOVE_TOOL, CREATE_TOOL, UNDO_CREATE_TOOL],
    directOnly: true,
    viaCallTool: true,
    switchName: EVENTS_SWITCH,
    on: canMove,
    off: (c) => `“${EVENTS_SWITCH}” isn't on for ${c.name}`,
    viaServer: (c) => `Athena can't change events through ${c.name}'s server`,
  },
  documents: {
    // Notion's tools (documents-rules.ts notionWriteProblem checks each request); Google Docs writes through its
    // own request gate (googleDocsRequestProblem) and has no tools.
    tools: DOCUMENTS_WRITE_TOOLS,
    directOnly: false,
    viaCallTool: false,
    switchName: "Let Athena create pages",
    // The switch is the parent page chosen for the account (lib/documents.ts), which the documents port checks.
  },
};

const BY_TOOL = new Map<string, WriteCapabilityId>(
  (Object.entries(WRITE_CAPABILITIES) as Array<[WriteCapabilityId, WriteCapability]>).flatMap(([id, w]) => w.tools.map((t) => [t, id] as [string, WriteCapabilityId])),
);

/** The write capability a tool belongs to, or undefined when it isn't one of Athena's writes. */
export const writeCapabilityOf = (tool: string): WriteCapabilityId | undefined => BY_TOOL.get(tool);

/** Is this one of the writes callTool owns (drafts, answers, adding and moving events)? */
export const isCallToolWrite = (tool: string): boolean => {
  const cap = writeCapabilityOf(tool);
  return !!cap && WRITE_CAPABILITIES[cap].viaCallTool;
};

/** Does this account's connection opt in to this write capability (its manifest's `provides`)? */
export function providesWrite(c: { provider: string; auth_type: string; oauth?: { google_route?: string } | null }, cap: WriteCapabilityId): boolean {
  const m = SOURCE_MANIFESTS.find((s) => s.id === c.provider);
  return !!m && !!connectionFor(m, c)?.provides.includes(cap);
}

/** Does an adapter offer this tool to the account? A read always; one of the writes above only with its switch on. */
export function offersTool(c: { provider: string; scope: string }, tool: string): boolean {
  const cap = writeCapabilityOf(tool);
  const on = cap ? WRITE_CAPABILITIES[cap].on : undefined;
  return !on || on(c);
}
