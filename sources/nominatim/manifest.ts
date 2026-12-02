// Nominatim: OpenStreetMap's place search, built in, with no key or account (./api.ts). Finds addresses and towns,
// and names the places a day's stops were.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "nominatim",
  label: "Nominatim",
  tagline: "OpenStreetMap's place search, no key needed",
  icon: "search",
  category: "other",
  order: 30_100,
  regions: "*",
  hosts: ["nominatim.openstreetmap.org"],
  account: false,
  url: "https://nominatim.openstreetmap.org",
  auth: "none",
  connections: [{ id: "open", auth: "none", via: "public", provides: ["geocode"] }],
  capabilities: { geocode: { about: "Addresses, towns and the places you stop", reverse: true, default: true } },
  scope: "",
  readTools: [],
  recipes: [],
  help: "Athena sends Nominatim an address or a town to find, or a spot to name. It never sends a Place's name. It asks once a second at most and keeps each answer, so the same lookup isn't sent again.",
});
