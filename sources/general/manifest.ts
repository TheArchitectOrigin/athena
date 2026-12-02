// General: receipt senders and saved-link rules that need no folder of their own, one line each in receipts.ts and
// saved-kinds.ts, and the airports and airlines flights know (airports.ts). Read the same way as a manifest's own
// `receipts`, `savedKinds` and `airports`. No account, and Athena never contacts any of them for these.
import { defineSource } from "../../lib/sources/types";
import { AIRLINE_ICAO, AIRPORT_TABLE } from "./airports";
import { RECEIPTS } from "./receipts";
import { SAVED_KINDS } from "./saved-kinds";

export default defineSource({
  id: "general",
  label: "General",
  tagline: "Receipt senders and link kinds with no folder of their own",
  icon: "globe",
  category: "other",
  url: "",
  auth: "none",
  scope: "",
  readTools: [],
  recipes: [],
  hosts: [],
  regions: "*",
  order: 39_000,
  account: false,
  connections: [{ id: "lists", auth: "none", via: "public", provides: [] }],
  capabilities: {},
  receipts: { senders: RECEIPTS },
  savedKinds: SAVED_KINDS,
  airports: { table: AIRPORT_TABLE, airlines: AIRLINE_ICAO },
  help: "One line per sender or link kind. Athena never contacts these services.",
});
