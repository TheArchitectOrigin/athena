// Trakt's part of filling in Watch & read's details (netlify/lib/watch-enrich.ts): a title's summary.
import { getConnectorWithSecrets, listConnectors } from "../../lib/connectors";
import type { TraktSummary } from "../../netlify/lib/watch-enrich";

/** Trakt's summary for a path, or undefined when no Trakt account is connected. */
export async function traktSummary(path: string): Promise<TraktSummary | null | undefined> {
  const found = (await listConnectors()).find((c) => c.provider === "trakt" && c.status === "connected");
  const account = found ? await getConnectorWithSecrets(found.id) : null;
  if (!account?.secrets.tokens) return undefined;
  const { TraktSession } = await import("./api");
  const r = await new TraktSession(account.connector, account.secrets).get<TraktSummary>(path, { extended: "full" });
  return r.items ?? null;
}
