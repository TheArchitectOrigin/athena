/**
 * The server half of the `documents` capability (lib/capabilities/documents.ts): what a source implements so
 * lib/documents.ts can send a note to it, and the entry that makes defineServer require it.
 *
 * The driver owns the record of what Athena made (document_exports): which account, which note, the ids, the folder
 * row, and the rule that only those ids may change. A source only reaches the service, and must refuse any change to
 * an id that isn't in `owned`, before anything leaves Athena: each implementation keeps its own gate
 * (googleDocsRequestProblem in lib/documents-rules.ts; a source that writes through MCP, its `writeProblem`).
 */
import type { Connector, ConnectorSecrets } from "../connectors";
import type { OpenConnector } from "../../netlify/lib/connectors/mcp-client";

/** How a source reaches the service: the real ones by default; a test passes fakes. */
export interface DocumentsIo {
  fetch: typeof fetch;
  /** Open an MCP account (callTool and callDocumentsWrite still run on what it returns). */
  open(connectorId: string): Promise<OpenConnector>;
  /** A direct account's stored sign-in, for a source that calls the service's own API. Null when it's gone. */
  account(connectorId: string): Promise<{ connector: Connector; secrets: ConnectorSecrets } | null>;
}

export interface DocumentsContext {
  connectorId: string;
  /** Every id Athena made in this account (its folder included): the only ones it may change. Added to as it makes more. */
  owned: Set<string>;
  /**
   * The one container Athena made in this account, if any: Google's "Athena" folder, Notion's "Removed by Athena" page.
   * Null until a source returns one.
   */
  folder: string | null;
  /** needsParent: the page the owner picked for new ones. Null when they haven't. */
  parent: string | null;
  io: DocumentsIo;
}

/** A container a source made (or found it had made before), for the driver to record. */
export interface MadeFolder {
  id: string;
  title: string;
  url?: string;
}

/** What a write through MCP is checked against: the parent the owner picked, what Athena made, and its own container. */
export interface DocumentsWriteRules {
  parentId: string | null;
  own: ReadonlySet<string>;
  removedId?: string | null;
}

export interface DocumentsSource {
  /** Make a doc or page from Markdown. A folder it needed and made comes back too. */
  create(ctx: DocumentsContext, input: { title: string; markdown: string }): Promise<{ id: string; url: string; folder?: MadeFolder }>;
  /** Rewrite one Athena made: its title and content. */
  replace(ctx: DocumentsContext, input: { id: string; title: string; markdown: string }): Promise<void>;
  /** Take one Athena made away, where the owner can still get it back. A folder it needed and made comes back too. */
  undo(ctx: DocumentsContext, input: { id: string }): Promise<{ folder?: MadeFolder }>;
  /** needsParent only: pages the account can see, for the parent picker. An ordinary read, under the account's own allowlist. */
  parents?(ctx: Pick<DocumentsContext, "connectorId" | "io">, query: string): Promise<Array<{ id: string; title: string; url: string }>>;
  /** needsParent only: the parent's id as the source writes it, or null when the value isn't one of its ids. */
  parentId?(value: string): string | null;
  /**
   * A source that writes with MCP tools (its manifest's `writeTools`): null when this call is one Athena may make,
   * else why not. callDocumentsWrite (mcp-client.ts) runs it before anything leaves Athena; without it, no write goes.
   */
  writeProblem?(tool: string, args: unknown, rules: DocumentsWriteRules): string | null;
}

declare module "../../netlify/lib/sources" {
  interface CapabilityImplementations {
    documents: DocumentsSource;
  }
}
