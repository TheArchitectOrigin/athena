// Apple Maps: its links in a note, shown as Athena's own still of the spot (./player.ts), and a maps app for "Open map"
// and "Directions" (./directions.ts). No account, and nothing in a note loads from Apple.
import { defineSource } from "../../lib/sources/types";
import { DIRECTIONS } from "./directions";
import { appleMaps } from "./player";

export default defineSource({
  id: "apple-maps",
  label: "Apple Maps",
  tagline: "Places in a note, and directions",
  icon: "car",
  category: "travel",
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
  embeds: [{ provider: "apple-maps", name: "Apple Maps", kind: "map", mark: "#3a8bf5", frames: [], read: appleMaps }],
  directions: DIRECTIONS,
  app: { noMark: true },
  help: "Apple Maps links in a note show the spot, and Apple Maps can open places and directions.",
});
