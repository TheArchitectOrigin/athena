/**
 * The adapter for a live source that takes a pasted key (TfL, National Rail, Google Maps routes: each
 * sources/<id>/server.ts builds one with keyAdapter). No tools: no collection or Claude reads them. Athena asks them
 * itself (netlify/lib/live-travel.ts, netlify/lib/proactive/directions.ts), with the key from travel-key.ts.
 *
 * Opening an account ("Check connection", and when it's added) makes the one small read-only request the source
 * names (KeyCheck.request). Nothing about the owner is sent. The key is never logged or put in a message.
 */
import type { Connector, ConnectorSecrets } from "../../../lib/connectors";
import type { DirectAdapter } from "./direct";
import { clearTravelKeys } from "../travel-key";

const TIMEOUT_MS = 8_000;

/** How a keyed source checks a key, and what it says when the key is wrong. */
export interface KeyCheck {
  /** The source's id (its accounts' provider). */
  provider: string;
  /** How messages name it: "TfL". */
  name: string;
  /** Where the owner manages the key. */
  website: string;
  /** What to tell the owner when the key is refused. */
  badKey: string;
  /** The one request a check makes, with the key. */
  request(key: string): { url: string; init: RequestInit };
  /** Statuses that mean the key itself is wrong, beyond 401 and 403 (Google says a bad key with 400). */
  refused?: number[];
}

/** A key that didn't work. `owner`: the owner has to fix it (the account shows needs_auth). */
export class TravelKeyError extends Error {
  constructor(
    readonly kind: string,
    readonly status: number,
    message: string,
    readonly owner = false,
  ) {
    super(message);
    this.name = "TravelKeyError";
  }
}

/** Check a key with one small read. Resolves when it works; throws a TravelKeyError when it doesn't. */
export async function checkKey(spec: KeyCheck, key: string, f: typeof fetch = fetch): Promise<void> {
  const { name, provider } = spec;
  if (!key.trim()) throw new TravelKeyError(provider, 401, `Paste your ${name} key.`, true);
  const { url, init } = spec.request(key.trim());
  let res: Response;
  try {
    res = await f(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new TravelKeyError(provider, 0, `Couldn't reach ${name}. Try again in a minute.`);
  }
  if (res.ok) return;
  if (res.status === 401 || res.status === 403 || spec.refused?.includes(res.status)) throw new TravelKeyError(provider, res.status, spec.badKey, true);
  if (res.status === 429) throw new TravelKeyError(provider, 429, `${name} is limiting how often Athena can ask right now. Try again in a few minutes.`);
  if (res.status >= 500) throw new TravelKeyError(provider, res.status, `${name} is having trouble right now. Try again in a few minutes.`);
  throw new TravelKeyError(provider, res.status, `${name} refused that (${res.status}).`);
}

const NOTHING = { text: "This account has nothing to read: Athena asks it itself for live travel.", isError: true };

/** A keyed live source's adapter: its key is checked on open, and nothing else can be called. */
export function keyAdapter(spec: KeyCheck, fetchImpl?: typeof fetch): DirectAdapter {
  return {
    id: "live-travel",
    handles: (c) => c.provider === spec.provider && c.auth_type === "token",
    tools: () => [],
    serverInfo: () => ({ website_url: spec.website }),
    async open(_connector: Connector, secrets: ConnectorSecrets) {
      await checkKey(spec, secrets.token ?? "", fetchImpl ?? fetch);
      // A new or changed key applies at once in this instance.
      clearTravelKeys();
      return { tools: [], call: async () => NOTHING };
    },
    accountProblem: (error) => error instanceof TravelKeyError && error.owner,
    failure: (error) => (error instanceof TravelKeyError ? { status: error.owner ? "needs_auth" : "error", detail: error.message } : null),
  };
}
