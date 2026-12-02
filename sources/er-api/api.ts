// ExchangeRate-API's open endpoint: today's rates against the dollar, no key, updated once a day. Only a request for
// the dollar's rates is sent. This is the only file that knows its URL and answer.
import { cleanRates, type Rates } from "../../lib/capabilities/fx";

export const ER_API_URL = "https://open.er-api.com/v6/latest/USD";

/** Its answer, read: only three-letter codes with positive finite rates. Null for anything else. */
export function readRates(body: unknown): Rates | null {
  const b = body as { result?: unknown; base_code?: unknown; rates?: unknown } | null;
  if (!b || b.result !== "success" || b.base_code !== "USD") return null;
  return cleanRates(b.rates);
}

/** Today's rates, or null when it can't be reached or answers something else. Never throws. */
export async function latestRates(f: typeof fetch): Promise<Rates | null> {
  try {
    const res = await f(ER_API_URL, { signal: AbortSignal.timeout(4_000), headers: { Accept: "application/json" } });
    return res.ok ? readRates(await res.json()) : null;
  } catch {
    return null;
  }
}
