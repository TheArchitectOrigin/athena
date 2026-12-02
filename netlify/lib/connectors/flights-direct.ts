/**
 * The adapter for a live source that needs no sign-in (OpenSky: sources/opensky/server.ts builds one with
 * openAdapter). No tool: no collection or Claude reads it. Athena asks it itself (netlify/lib/live-flights.ts), with
 * or without the account; adding it in Sources only says so.
 */
import type { DirectAdapter } from "./direct";

const NOTHING = { text: "This account has nothing to read here: Athena asks it itself for live flight times.", isError: true };

export function openAdapter(spec: { provider: string; website: string }): DirectAdapter {
  return {
    id: "flights",
    handles: (c) => c.provider === spec.provider && c.auth_type === "none",
    tools: () => [],
    serverInfo: () => ({ website_url: spec.website }),
    open: async () => ({ tools: [], call: async () => NOTHING }),
    accountProblem: () => false,
    failure: () => null,
  };
}
