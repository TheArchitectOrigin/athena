// Google Maps Timeline: no account. Its export file is read on the device (./parse.ts, ./sheet.ts) and only the
// visits go to the places route, sealed with where you've been. Opened from the Places page, its card in "Add an
// account" and a Swarm account's page. Athena never contacts Google for it.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "google-timeline",
  label: "Google Maps Timeline",
  tagline: "Import a file from your phone",
  icon: "pin",
  category: "travel",
  order: 755,
  regions: "*",
  hosts: [],
  account: false,
  sealed: true,
  url: "",
  auth: "none",
  connections: [{ id: "file", auth: "none", via: "public", provides: ["places"] }],
  capabilities: { places: { kinds: ["visit"] } },
  scope: "",
  readTools: [],
  recipes: [],
  help: "No sign-in. Export your Timeline from Google Maps on your phone and import the file on the Places page. Only the visits leave your device, and they're encrypted.",
  app: { noMark: true },
});
