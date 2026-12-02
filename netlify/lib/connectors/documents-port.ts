/**
 * lib/documents.ts's way to the providers: every source that implements `documents` (sources/<id>/server.ts, from
 * the registry) and how they reach the service. Google Docs goes through its own API with the request gate in
 * sources/google-docs/adapter.ts; Notion through callDocumentsWrite in mcp-client.ts. Tests swap the transports (a fake fetch, a fake MCP
 * client) so every gate still runs, or add a source of their own.
 */
import type { DocumentsIo, DocumentsSource } from "../../../lib/capabilities/documents.server";
import { SOURCE_SERVERS } from "../../../sources/server";
import { capabilityOf } from "../sources";
import { getConnectorWithSecrets } from "../../../lib/connectors";
import { openConnector } from "./mcp-client";

/** The real transports, with any a test passes in their place. */
export function documentsIo(deps: Partial<DocumentsIo> = {}): DocumentsIo {
  return { fetch: deps.fetch ?? ((...a) => fetch(...a)), open: deps.open ?? openConnector, account: deps.account ?? getConnectorWithSecrets };
}

/** Each provider's `documents` implementation, by provider id. */
export function documentSources(): Map<string, DocumentsSource> {
  const out = new Map<string, DocumentsSource>();
  for (const s of SOURCE_SERVERS) {
    const impl = capabilityOf(s, "documents");
    if (impl) out.set(s.id, impl);
  }
  return out;
}
