// Google Maps: its links in a note, shown as Athena's own still of the spot (./player.ts), and a maps app for "Open map"
// and "Directions" (./directions.ts). No account, and nothing in a note loads from Google.
import { defineSource } from "../../lib/sources/types";
import { DIRECTIONS } from "./directions";
import { googleMaps } from "./player";

export default defineSource({
  id: "google-maps",
  label: "Google Maps",
  tagline: "Places in a note, and directions",
  icon: "car",
  category: "travel",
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
  embeds: [{ provider: "google-maps", name: "Google Maps", kind: "map", mark: "#34a853", frames: [], read: googleMaps }],
  directions: DIRECTIONS,
  app: { noMark: true },
  help: "A Google Maps link in a note shows the spot on Athena's own map. You can also pick Google Maps for Open map and Directions.",
});
