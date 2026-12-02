/**
 * Web search: how Ask looks things up online. A service: the owner picks which source searches in Settings → Services
 * (lib/source-settings.ts). The built-in one is the model provider's own search tool, which Ask hands its queries to
 * (lib/llm/web.ts); a source with its own API (a search engine with a key) implements search() in its server half
 * (./search.server.ts) instead.
 *
 * Pure: shared by the app, the server and the manifests.
 */

/** What a search source says about itself in its manifest. */
export interface WebSearchMeta {
  /** How it searches, shown on Services: "Through Claude, whichever model answers". */
  about: string;
  /** Ask's own search tool does the searching: nothing to call here. */
  builtin?: true;
  /** Athena searches with it until the owner picks another. */
  default?: true;
}

/** One result, as a search source gives it. */
export interface WebResult {
  title: string;
  url: string;
  /** A line or two from the page. */
  snippet?: string;
  /** How old the page is, in the source's words ("3 days ago"). */
  age?: string;
}

/** A result Ask can cite: an http(s) link and a title. */
export const isWebResult = (r: unknown): r is WebResult => {
  const x = r as WebResult | null;
  return !!x && typeof x.title === "string" && !!x.title.trim() && typeof x.url === "string" && /^https?:\/\/\S+$/i.test(x.url);
};
