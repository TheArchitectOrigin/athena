// General: receipt senders, embed players, saved-link rules and maps apps that need no folder of their own, one line
// each in receipts.ts, embeds.ts, saved-kinds.ts and directions.ts, and the airports and airlines flights know
// (airports.ts). Read the same way as a manifest's own `receipts`, `embeds`, `savedKinds`, `directions` and
// `airports`. No account, and Athena never contacts any of them for these.
import { defineSource } from "../../lib/sources/types";
import { AIRLINE_ICAO, AIRPORT_TABLE } from "./airports";
import { DIRECTIONS } from "./directions";
import { EMBEDS } from "./embeds";
import { RECEIPTS } from "./receipts";
import { SAVED_KINDS } from "./saved-kinds";

export default defineSource({
  id: "general",
  label: "General",
  tagline: "Receipt senders, link players, link kinds and maps apps with no folder of their own",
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
  embeds: EMBEDS,
  savedKinds: SAVED_KINDS,
  directions: DIRECTIONS,
  airports: { table: AIRPORT_TABLE, airlines: AIRLINE_ICAO },
  help: "One line per sender, player, link kind or maps app. Athena never contacts these services.",
});
