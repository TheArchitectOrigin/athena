// OpenStreetMap: a maps app for "Open map" and "Directions" (./directions.ts). No account, and Athena never contacts
// it for these.
import { defineSource } from "../../lib/sources/types";
import { DIRECTIONS } from "./directions";

export default defineSource({
  id: "openstreetmap",
  label: "OpenStreetMap",
  tagline: "Directions",
  icon: "car",
  category: "travel",
  order: 30_020,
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
  directions: DIRECTIONS,
  app: { noMark: true },
  help: "You can pick OpenStreetMap for Open map and Directions.",
});
