/**
 * Web search, the server half: every source whose connections provide "search.web" hands defineServer one of these.
 * The built-in source says so and does nothing here: Ask's own search tool searches (lib/llm/web.ts). A search engine
 * with its own API implements search().
 */
import type { OpenSettings } from "../../netlify/lib/source-settings";
import type { WebResult } from "./search";

export type WebSearchImplementation =
  | { builtin: true }
  | {
      /** Results for `query`, best first; only the query is sent. Throws when the source can't be reached or refuses. */
      search(s: OpenSettings, query: string, c: { fetch: typeof fetch; limit?: number }): Promise<WebResult[]>;
    };

declare module "../../netlify/lib/sources" {
  interface CapabilityImplementations {
    "search.web": WebSearchImplementation;
  }
}
