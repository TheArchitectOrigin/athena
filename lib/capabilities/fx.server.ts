/**
 * Exchange rates, the server half: every source whose connections provide "fx" hands defineServer one of these, and
 * lib/fx.ts asks the owner's pick for today's rates.
 */
import type { OpenSettings } from "../../netlify/lib/source-settings";
import type { Rates } from "./fx";

export interface FxImplementation {
  /** Today's rates against the dollar (read through cleanRates, ./fx.ts), or null when it can't give them. */
  rates(s: OpenSettings, c: { fetch: typeof fetch }): Promise<Rates | null>;
}

declare module "../../netlify/lib/sources" {
  interface CapabilityImplementations {
    fx: FxImplementation;
  }
}
