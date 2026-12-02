/**
 * Link previews through the owner's connected accounts (lib/link-previews.ts
 * PreviewSource). Registered once, when the rich links routes load.
 *
 *  - Each source whose manifest has `linkPreview` (Notion): when one of its
 *    accounts is connected and allows the tool, a link it matches is read
 *    through it, so a private page gets its real title and opening lines
 *    instead of a sign-in page. Read-only: the tool is one of the source's
 *    read tools. Whatever it sends is sealed with the rest of the preview.
 *
 * No account, a signed-out one, or an error: null, and the page is read like
 * any other.
 */
import { listConnectors } from "../../../lib/connectors";
import { registerPreviewSource } from "../../../lib/link-previews";
import type { SourceManifest } from "../../../lib/sources/types";
import { SOURCE_MANIFESTS } from "../../../sources/index";
import { callTool, openConnector } from "../connectors/mcp-client";

const TIMEOUT_MS = 8_000;

/** Replaceable in tests. */
export const connectorPreviewDeps = { listConnectors, openConnector, callTool };

function within<T>(ms: number, run: Promise<T>): Promise<T> {
  return Promise.race([run, new Promise<T>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms).unref?.())]);
}

/** A link read through a connected account of the source, or null when there's none or it can't be read. */
export async function readThrough(provider: string, spec: NonNullable<SourceManifest["linkPreview"]>, url: string): Promise<ReturnType<typeof spec.read>> {
  const accounts = await connectorPreviewDeps.listConnectors();
  const account = accounts.find((c) => c.provider === provider && c.status === "connected" && c.allowed_tools.includes(spec.tool));
  if (!account) return null;
  const open = await connectorPreviewDeps.openConnector(account.id);
  try {
    const r = await within(TIMEOUT_MS, connectorPreviewDeps.callTool(open, spec.tool, { id: url }));
    return r.isError ? null : spec.read(r.text);
  } finally {
    await open.close().catch(() => undefined);
  }
}

for (const m of SOURCE_MANIFESTS) {
  const spec = m.linkPreview;
  if (spec) registerPreviewSource({ id: m.id, matches: spec.matches, read: (url) => readThrough(m.id, spec, url) });
}
