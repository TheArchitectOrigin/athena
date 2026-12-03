// TMDB: film and show posters, and their genres, running time, year and keywords for Watch & read (./lookups.ts),
// once the owner adds a key (./key.ts): in Settings → Services → Maps and artwork, or on its page under Services. No account: not
// in "Add an account".
import { defineSource } from "#lib/sources/types";
import type { ArtMeta } from "#lib/capabilities/art";

export default defineSource({
  id: "themoviedb",
  label: "TMDB",
  tagline: "Film and show posters and details, with your own key",
  icon: "film",
  category: "other",
  order: 31_200,
  regions: "*",
  hosts: ["api.themoviedb.org", "image.tmdb.org"],
  account: false,
  url: "https://api.themoviedb.org/3",
  auth: "none",
  connections: [{ id: "key", auth: "none", via: "settings", provides: ["art", "metadata"] }],
  // Its keys start "tmdb:", as they did before it had a folder.
  capabilities: { art: { kinds: ["film", "show"], images: ["image.tmdb.org"], keyPrefix: "tmdb:" } satisfies ArtMeta, metadata: { kinds: ["film", "show"] } },
  settings: [{ id: "api_key", kind: "secret", label: "API key", placeholder: "Paste it here", help: "Free from TMDB: copy the API key under Settings, then API." }],
  app: {
    keyGuide: {
      steps: [
        { title: "Make a free account at TMDB", open: "https://www.themoviedb.org/settings/api" },
        { title: "Copy the API key under Settings, then API" },
        { title: "Paste the key here", fields: "key" },
      ],
    },
  },
  scope: "",
  readTools: [],
  recipes: [],
  help: "With your TMDB key, Athena looks up film and show posters and details on TMDB. It sends only a title and, when known, its year.",
});
