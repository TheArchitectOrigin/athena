// ExchangeRate-API: the built-in exchange rates, with no key or account (./api.ts). AI spend reads them to show
// dollars in the owner's currency (lib/fx.ts).
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "er-api",
  label: "ExchangeRate-API",
  tagline: "Daily rates, no key needed",
  icon: "wallet",
  category: "other",
  order: 30_200,
  regions: "*",
  hosts: ["open.er-api.com"],
  account: false,
  url: "https://open.er-api.com",
  auth: "none",
  connections: [{ id: "open", auth: "none", via: "public", provides: ["fx"] }],
  capabilities: { fx: { about: "Updated once a day", default: true } },
  scope: "",
  readTools: [],
  recipes: [],
  help: "Athena asks ExchangeRate-API for the day's rates against the dollar, once a day. Nothing about you is sent.",
});
