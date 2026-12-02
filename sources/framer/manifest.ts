// Framer: a player for published Framer sites in a note (./player.ts). No account; the site loads only when the owner
// taps it, and its frame can't open new tabs.
import { defineSource } from "../../lib/sources/types";
import { framer } from "./player";

export default defineSource({
  id: "framer",
  label: "Framer",
  tagline: "Published sites in a note",
  icon: "pen",
  category: "design",
  order: 30_010,
  regions: "*",
  hosts: [],
  account: false,
  url: "",
  auth: "none",
  connections: [{ id: "links", auth: "none", via: "public", provides: [] }],
  capabilities: {},
  scope: "",
  readTools: [],
  recipes: [],
  embeds: [{ provider: "framer", name: "Framer", kind: "canvas", site: true, mark: "#0055ff", frames: ["https://*.framer.website", "https://*.framer.app"], read: framer }],
  app: { noMark: true },
  help: "A published Framer site in a note opens in place, once you tap it.",
});
