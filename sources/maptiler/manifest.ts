// MapTiler: the squares of map Athena draws day maps and Place maps on, with the owner's own free key (./server.ts).
// No account in the directory: the key is set on its page in Settings → Services, or in Settings → Services → Maps and artwork.
import { defineSource } from "#lib/sources/types";

export default defineSource({
  id: "maptiler",
  label: "MapTiler",
  tagline: "Maps with your own free key",
  icon: "pin",
  category: "other",
  order: 20_100,
  regions: "*",
  hosts: ["api.maptiler.com"],
  account: false,
  url: "https://api.maptiler.com",
  auth: "none",
  connections: [{ id: "key", auth: "none", via: "settings", provides: ["map.tiles"] }],
  capabilities: { "map.tiles": { about: "Dataviz style, light and dark" } },
  settings: [{ id: "api_key", kind: "secret", label: "API key", placeholder: "Paste it here", help: "Free from MapTiler: sign in, then open API keys." }],
  app: {
    keyGuide: {
      steps: [
        { title: "Make a free account at MapTiler", open: "https://cloud.maptiler.com/auth/widget?next=https://cloud.maptiler.com/account/keys/&mode=signup" },
        { title: "Copy the key on the API keys page" },
        { title: "Paste the key here", fields: "key" },
      ],
    },
  },
  scope: "",
  readTools: [],
  recipes: [],
  help: "MapTiler is only asked for squares of map, by number, with your key. It never gets the names or addresses of your places.",
});
