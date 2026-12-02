// ExchangeRate-API against the exchange rates contract kit (lib/capabilities/fx.test-kit.ts), on made-up answers.
import { fxContract } from "../../lib/capabilities/fx.test-kit";
import manifest from "./manifest";
import { FX } from "./server";

fxContract("ExchangeRate-API", {
  manifest,
  implementation: FX,
  answer: () => ({ result: "success", base_code: "USD", rates: { USD: 1, GBP: 0.79, EUR: 0.92, bad: 3, JPY: -1 } }),
  expect: { USD: 1, GBP: 0.79, EUR: 0.92 },
});
