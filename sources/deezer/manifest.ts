// Deezer: an album's cover by artist and title, for music with no cover from its own source (./lookups.ts). No key or
// account: a public source, not in "Add an account".
import { defineSource } from "../../lib/sources/types";
import type { ArtMeta } from "../../lib/capabilities/art";

export default defineSource({
  id: "deezer",
  label: "Deezer",
  tagline: "Album covers, no key needed",
  icon: "music",
  category: "other",
  order: 31_100,
  regions: "*",
  hosts: ["api.deezer.com", "cdn-images.dzcdn.net", "e-cdns-images.dzcdn.net"],
  account: false,
  url: "https://api.deezer.com",
  auth: "none",
  connections: [{ id: "open", auth: "none", via: "public", provides: ["art"] }],
  capabilities: { art: { kinds: ["album"], images: ["cdn-images.dzcdn.net", "e-cdns-images.dzcdn.net"] } satisfies ArtMeta },
  scope: "",
  readTools: [],
  recipes: [],
  help: "Athena looks up album covers on Deezer, with no key or account. It sends only an artist's name and an album or track title.",
});
