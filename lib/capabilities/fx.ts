/**
 * Exchange rates: dollars into the owner's own currency, for AI spend (lib/fx.ts, lib/spend.ts). A service: the owner
 * picks which source gives them in Settings → Services (lib/source-settings.ts). Nothing about the owner is sent:
 * only a request for today's rates against the dollar.
 *
 * Pure: shared by the app, the server and the manifests. The server half is ./fx.server.ts.
 */

/** What a rates source says about itself in its manifest. */
export interface FxMeta {
  /** How fresh its rates are, shown on Services: "Updated once a day". */
  about: string;
  /** Athena uses it until the owner picks another: the built-in one. */
  default?: true;
}

/** Units of each currency to one dollar, by three-letter code. */
export type Rates = Record<string, number>;

/** Only three-letter codes with positive, finite rates, and the dollar at 1. Null when that leaves nothing usable. */
export function cleanRates(raw: unknown): Rates | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Rates = {};
  for (const [code, v] of Object.entries(raw as Record<string, unknown>)) {
    if (/^[A-Z]{3}$/.test(code) && typeof v === "number" && Number.isFinite(v) && v > 0) out[code] = v;
  }
  return out.USD === 1 ? out : null;
}
