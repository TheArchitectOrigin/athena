// General: receipt senders, embed players and saved-link rules that need no folder of their own, one line each in
// receipts.ts, embeds.ts and saved-kinds.ts. Read the same way as a manifest's own `receipts`, `embeds` and
// `savedKinds`. No account, and Athena never contacts any of them for these.
import { defineSource } from "../../lib/sources/types";
import { EMBEDS } from "./embeds";
import { RECEIPTS } from "./receipts";
import { SAVED_KINDS } from "./saved-kinds";

export default defineSource({
  id: "general",
  label: "General",
  tagline: "Receipt senders, link players and link kinds with no folder of their own",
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
  help: "One line per sender, player or link kind. Athena never contacts these services.",
});
