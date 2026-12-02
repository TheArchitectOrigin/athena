// What AI makers' server halves share: the endpoint for the owner's own key, and a key checked before it's kept, by
// listing the maker's models (free, and it proves the key can reach them). Nothing here logs a key.
import { AiSourceError } from "../../../lib/capabilities/ai";
import type { AiImplementation } from "../../../lib/capabilities/ai.server";
import type { OpenSettings, SettingsServer } from "../../../netlify/lib/source-settings";

/** The owner's key from a maker's settings, or null when none is saved. */
export const keyOf = (s: OpenSettings): string | null => (typeof s.values.api_key === "string" && s.values.api_key ? s.values.api_key : null);

/** Requests go to the maker's own address with the owner's key, once one is saved. */
export const ownKey = (base: string): AiImplementation => ({
  endpoint: (s) => {
    const key = keyOf(s);
    return key ? { base, key } : null;
  },
});

/**
 * A key checked against the maker before it's kept: `probe` makes one free call with it. A refusal (401 or 403) says
 * so in the maker's name; anything else that fails says it couldn't be reached, and nothing is kept either way.
 */
export function keyCheck(label: string, probe: (key: string, signal: AbortSignal) => Promise<Response>): SettingsServer {
  return {
    async check(next, changed) {
      if (!changed.has("api_key")) return;
      const key = keyOf(next);
      if (!key) throw new AiSourceError(`Paste your ${label} key first.`, 400, "bad_key");
      let res: Response;
      try {
        res = await probe(key, AbortSignal.timeout(10_000));
      } catch {
        throw new AiSourceError(`Couldn't reach ${label} to check the key. Try again in a moment.`, 502, "unreachable");
      }
      if (res.status === 401 || res.status === 403) throw new AiSourceError(`${label} didn't accept that key. Check you copied all of it, or make a new one.`, 400, "bad_key");
      if (!res.ok) throw new AiSourceError(`${label} couldn't check the key just now (it answered ${res.status}). Try again in a moment.`, 502, "failed");
      const now = new Date().toISOString();
      return { state: { problem: null, checked_at: now, connected_at: now } };
    },
  };
}
