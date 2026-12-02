/**
 * Web search, the server half: every source whose connections provide "search.web" hands defineServer one of these.
 * The built-in source says so and does nothing here: Ask's own search tool searches (lib/llm/web.ts). A search engine
 * with its own API implements search(), and when the owner picks it in Services, Ask calls it (chosenWebSearch below,
 * lib/answer.ts).
 */
import type { OpenSettings } from "../../netlify/lib/source-settings";
import { isWebResult, type WebResult } from "./search";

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

/** A search source Ask calls itself, with its backup behind it. */
export interface WebSearcher {
  /** The one in use, for the log. */
  label: string;
  /** Results Ask can cite, best first. Throws when no source answered. */
  search(query: string, limit?: number): Promise<WebResult[]>;
}

/** Results for one search, at most. */
export const WEB_RESULTS = 8;

/**
 * From the sources to try, in order: null when the first is the built-in one (Ask's own search tool searches);
 * otherwise each in turn until one answers, stopping at a built-in backup, which Ask can't call. Pure.
 */
export function webSearcherOf(found: ReadonlyArray<{ manifest: { label: string }; impl: WebSearchImplementation; settings: OpenSettings }>, f: typeof fetch = fetch): WebSearcher | null {
  const own: Array<{ manifest: { label: string }; impl: Exclude<WebSearchImplementation, { builtin: true }>; settings: OpenSettings }> = [];
  for (const x of found) {
    if ("builtin" in x.impl) break;
    own.push({ ...x, impl: x.impl });
  }
  if (!own.length) return null;
  return {
    label: own[0].manifest.label,
    async search(query, limit = WEB_RESULTS) {
      let failure: unknown = new Error("No search source answered");
      for (const x of own) {
        try {
          return (await x.impl.search(x.settings, query, { fetch: f, limit })).filter(isWebResult).slice(0, limit);
        } catch (error) {
          console.warn(`Athena web search: ${x.manifest.label} didn't answer (${error instanceof Error ? error.name : "error"})`);
          failure = error;
        }
      }
      throw failure;
    },
  };
}

/** The web search the owner picked in Services, when it isn't the built-in one; null when it is. */
export async function chosenWebSearch(): Promise<WebSearcher | null> {
  const { useService } = await import("../../netlify/lib/source-settings");
  return webSearcherOf(await useService("search.web", { fallback: true }));
}
