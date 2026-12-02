// TMDB: film and show posters, and their genres, running time, year and keywords for Watch & read (./lookups.ts),
// once the owner adds a key in Settings → Maps and artwork (./key.ts). No account: a public source, not in "Add an
// account".
import { defineSource } from "../../lib/sources/types";
import type { ArtMeta } from "../../lib/capabilities/art";

export default defineSource({
  id: "themoviedb",
  label: "TMDB",
  tagline: "Film and show posters and details, with your key",
  icon: "film",
  category: "other",
  order: 31_200,
  regions: "*",
  hosts: ["api.themoviedb.org", "image.tmdb.org"],
  account: false,
  url: "https://api.themoviedb.org/3",
  auth: "none",
  connections: [{ id: "open", auth: "none", via: "public", provides: ["art", "metadata"] }],
  // Its keys start "tmdb:", as they did before it had a folder.
  capabilities: { art: { kinds: ["film", "show"], images: ["image.tmdb.org"], keyPrefix: "tmdb:" } satisfies ArtMeta, metadata: { kinds: ["film", "show"] } },
  scope: "",
  readTools: [],
  recipes: [],
  help: "With a TMDB key in Settings → Maps and artwork, Athena looks up film and show posters and details on TMDB. It sends only a title and, when known, its year.",
});
