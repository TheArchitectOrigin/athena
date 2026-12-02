// Loom: a player for its links in a note (./player.ts), and its links flagged as private before an assistant is shared
// (lib/team-share.ts). No account; the player loads from Loom only when the owner taps it.
import { defineSource } from "../../lib/sources/types";
import { loom } from "./player";

export default defineSource({
  id: "loom",
  label: "Loom",
  tagline: "Videos in a note",
  icon: "note",
  category: "meetings",
  order: 30_050,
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
  embeds: [{ provider: "loom", name: "Loom", kind: "video", mark: "#625df5", frames: ["https://www.loom.com"], read: loom }],
  privateHosts: ["loom.com"],
  app: { noMark: true },
  help: "A Loom link in a note plays in place, once you tap it.",
});
