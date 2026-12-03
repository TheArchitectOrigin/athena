// Stadia Maps: the squares of map Athena draws day maps and Place maps on, with the owner's own free key (./server.ts).
// No account in the directory: the key is set on its page in Settings → Services, or in Settings → Services → Maps and artwork.
import { defineSource } from "#lib/sources/types";

export default defineSource({
  id: "stadia",
  label: "Stadia Maps",
  tagline: "Maps with your own free key",
  icon: "pin",
  category: "other",
  order: 20_200,
  regions: "*",
  hosts: ["tiles.stadiamaps.com"],
  account: false,
  url: "https://tiles.stadiamaps.com",
  auth: "none",
  connections: [{ id: "key", auth: "none", via: "settings", provides: ["map.tiles"] }],
  capabilities: { "map.tiles": { about: "Alidade Smooth style, light and dark" } },
  settings: [{ id: "api_key", kind: "secret", label: "API key", placeholder: "Paste it here", help: "Free from Stadia Maps: sign in, then create an API key." }],
  app: {
    keyGuide: {
      steps: [
        { title: "Make a free account at Stadia Maps", open: "https://client.stadiamaps.com/signup/" },
        { title: "Make an API key and copy it" },
        { title: "Paste the key here", fields: "key" },
      ],
    },
  },
  scope: "",
  readTools: [],
  recipes: [],
  help: "Stadia Maps is only asked for squares of map, by number, with your key. It never gets the names or addresses of your places.",
});
