// Vimeo: a player for its links in a note (./player.ts). No account; the player loads from Vimeo only when the owner
// taps it.
import { defineSource } from "../../lib/sources/types";
import { vimeo } from "./player";

export default defineSource({
  id: "vimeo",
  label: "Vimeo",
  tagline: "Videos in a note",
  icon: "tv",
  category: "entertainment",
  order: 30_000,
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
  embeds: [{ provider: "vimeo", name: "Vimeo", kind: "video", mark: "#1ab7ea", frames: ["https://player.vimeo.com"], read: vimeo }],
  app: { noMark: true },
  help: "A Vimeo link in a note plays in place, once you tap it.",
});
