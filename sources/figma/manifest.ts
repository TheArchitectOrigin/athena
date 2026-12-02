// Figma: a player for its files in a note (./player.ts), and its links flagged as private before an assistant is
// shared (lib/team-share.ts). No account; the player loads from Figma only when the owner taps it.
import { defineSource } from "../../lib/sources/types";
import { figma } from "./player";

export default defineSource({
  id: "figma",
  label: "Figma",
  tagline: "Designs in a note",
  icon: "pen",
  category: "design",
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
  embeds: [{ provider: "figma", name: "Figma", kind: "canvas", mark: "#a259ff", frames: ["https://embed.figma.com"], read: figma }],
  privateHosts: ["figma.com"],
  app: { noMark: true },
  help: "A Figma link in a note opens in place, once you tap it.",
});
