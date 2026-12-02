// ExchangeRate-API's server half: today's rates (lib/capabilities/fx.server.ts), through ./api.ts.
import { defineServer } from "../../netlify/lib/sources";
import type { FxImplementation } from "../../lib/capabilities/fx.server";
import manifest from "./manifest";
import { latestRates } from "./api";

export const FX: FxImplementation = { rates: (_s, c) => latestRates(c.fetch) };

export default defineServer(manifest, { capabilities: { fx: FX } });
