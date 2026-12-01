/**
 * The server side of a source (sources/<id>/server.ts): the adapter that signs in to it and reads it. Server only.
 *
 * While a capability has no contract yet (lib/capabilities/), a source's server module only names its adapter
 * (netlify/lib/connectors/direct.ts DirectAdapter). Sources reached only through MCP, a file or email have no
 * server module.
 */
import type { SourceManifest } from "../../lib/sources/types";
import type { DirectAdapter } from "./connectors/direct";

export interface SourceServer {
  /** The manifest's id. */
  id: string;
  /** The adapter for the source's direct connections. Several sources may share one (Google's serves Gmail and Calendar). */
  adapter?: DirectAdapter;
}

export function defineServer(manifest: Pick<SourceManifest, "id">, server: Omit<SourceServer, "id">): SourceServer {
  return { id: manifest.id, ...server };
}
