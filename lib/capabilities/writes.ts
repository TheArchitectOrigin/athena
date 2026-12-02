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
 * The owner's setting for each write, per account (connectors.write_policy): Off, Ask me first or Allow. Off is
 * the switch off, as before. Ask me first is the switch on: Ask and flows show the card they always have. Allow
 * skips the card, and the write is still checked as above, with its receipt and Undo. An account with no stored
 * value reads its switch: on is Ask me first.
 *
 * lib/capabilities/writes.test.ts lists every (source, write tool) pair, so a change that adds a write shows there.
 */
import { SOURCE_MANIFESTS } from "../../sources/index";
import { connectionFor } from "../sources/types";
import { canDraft, DRAFT_TOOL } from "./mail";
import { DOCUMENTS_WRITE_TOOLS } from "./documents";
import { canMove, canRsvp, CREATE_TOOL, EVENTS_SWITCH, MOVE_TOOL, RSVP_SWITCH, RSVP_TOOL, UNDO_CREATE_TOOL } from "./calendar";

/** The drafts switch, as the account page names it. */
export const DRAFTS_SWITCH = "Let Athena save drafts";

export type WriteCapabilityId = "mail.drafts" | "calendar.rsvp" | "calendar.write" | "documents";

type Account = { provider: string; scope: string; name: string };

export interface WriteCapability {
  /** The only tools this capability writes with. */
  tools: readonly string[];
  /** Only through Athena's own adapters, never an MCP server. */
  directOnly: boolean;
  /**
   * Written by callTool, behind the switch below. False for documents: those writes go through their own port
   * (netlify/lib/connectors/documents-port.ts: callDocumentsWrite and Google Docs' request gate), never callTool.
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
  /** The line under the account page's control: what Allow does for this write. */
  allowMeans: string;
  /** For a write callTool never makes (viaCallTool false): the route that makes it, for callTool's refusal. */
  route?: string;
}

export const WRITE_CAPABILITIES: Readonly<Record<WriteCapabilityId, WriteCapability>> = {
  "mail.drafts": {
    tools: [DRAFT_TOOL],
    directOnly: false,
    viaCallTool: true,
    switchName: DRAFTS_SWITCH,
    on: canDraft,
    off: (c) => `“${DRAFTS_SWITCH}” is Off for ${c.name}`,
    allowMeans: "Allow saves each email Athena writes to Drafts straight away. You still send it yourself.",
  },
  "calendar.rsvp": {
    tools: [RSVP_TOOL],
    directOnly: true,
    viaCallTool: true,
    switchName: RSVP_SWITCH,
    on: canRsvp,
    off: (c) => `“${RSVP_SWITCH}” is Off for ${c.name}`,
    viaServer: (c) => `Athena can't answer invites through ${c.name}'s server`,
    allowMeans: "Allow sends your answer as soon as you give it in Ask. Undo puts the old answer back.",
  },
  "calendar.write": {
    tools: [MOVE_TOOL, CREATE_TOOL, UNDO_CREATE_TOOL],
    directOnly: true,
    viaCallTool: true,
    switchName: EVENTS_SWITCH,
    on: canMove,
    off: (c) => `“${EVENTS_SWITCH}” is Off for ${c.name}`,
    viaServer: (c) => `Athena can't change events through ${c.name}'s server`,
    allowMeans: "Allow adds or moves the event as soon as you ask. Undo puts it back.",
  },
  documents: {
    // The tools a source declares (Notion's: sources/notion/rules.ts checks each request); Google Docs writes through its
    // own request gate (googleDocsRequestProblem) and has no tools.
    tools: DOCUMENTS_WRITE_TOOLS,
    directOnly: false,
    viaCallTool: false,
    switchName: "Let Athena create pages",
    // The switch is the parent page chosen for the account (lib/documents.ts), which the documents port checks.
    allowMeans: "Allow makes the page as soon as you send a note from Ask. Undo moves it out of the way.",
    route: "when you send a note",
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

/**
 * A write tool a source declared for a capability with its own route (documents' port): callTool refuses it outright,
 * whatever the source and whatever the account's switches, so only that route reaches it. Undefined when it isn't one.
 */
export function portOnlyRoute(tool: string): string | undefined {
  const cap = writeCapabilityOf(tool);
  return cap && !WRITE_CAPABILITIES[cap].viaCallTool ? WRITE_CAPABILITIES[cap].route ?? "through its own route" : undefined;
}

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

// ---------- Off, Ask me first, Allow ----------

export type WritePolicy = "off" | "ask" | "allow";
export const WRITE_POLICIES: readonly WritePolicy[] = ["off", "ask", "allow"];
/** connectors.write_policy: the owner's choice per write capability. A missing one reads from the switch. */
export type WritePolicies = Partial<Record<WriteCapabilityId, WritePolicy>>;

/** The control's words, in order. */
export const POLICY_LABEL: Readonly<Record<WritePolicy, string>> = { off: "Off", ask: "Ask me first", allow: "Allow" };

export const isWritePolicy = (v: unknown): v is WritePolicy => typeof v === "string" && (WRITE_POLICIES as readonly string[]).includes(v);
export const isWriteCapability = (v: unknown): v is WriteCapabilityId => typeof v === "string" && Object.hasOwn(WRITE_CAPABILITIES, v);

/**
 * The setting in force. The switch is the provider's permission: without it, Off. With it, Allow only when the
 * owner picked Allow, Off when they picked Off (the switch is turned off with it, so this is belt and braces), and
 * Ask me first otherwise, so a switch that was on before this setting existed asks, as it always did. Pure.
 */
export function policyOf(switchOn: boolean, stored: WritePolicies | null | undefined, cap: WriteCapabilityId): WritePolicy {
  const picked = stored?.[cap];
  if (!switchOn || picked === "off") return "off";
  return picked === "allow" ? "allow" : "ask";
}

/** The same for a write callTool owns, read from the account's own switch. */
export function callToolPolicy(c: Pick<Account, "provider" | "scope"> & { write_policy?: WritePolicies | null }, cap: WriteCapabilityId): WritePolicy {
  const on = WRITE_CAPABILITIES[cap].on;
  return policyOf(!!on && on(c), c.write_policy, cap);
}
