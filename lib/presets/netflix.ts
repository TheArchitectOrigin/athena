/**
 * Netflix: an import-only account. Netflix has no API for your viewing
 * history and no sign-in Athena could use, but Viewing activity → Download
 * all gives a CSV per profile. So the account holds nothing (no address, no
 * key) and Athena never calls Netflix; its page offers the import
 * (app/src/components/netflix-import.ts → /api/connectors/:id/viewing).
 * Its manifest is sources/netflix/manifest.ts.
 */
/** Never fetched: createConnector wants an https address, and this is Netflix's. */
export const NETFLIX_URL = "https://www.netflix.com";

/** Netflix accounts are Athena's own (sources/netflix/history.ts's adapter), never an MCP server. */
export function netflixDirect(c: { provider: string; auth_type: string }): boolean {
  return c.provider === "netflix";
}
