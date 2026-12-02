// MusicBrainz: an artist's genres from its community tags, for Music's genre radar (./lookups.ts). No key or account:
// a public source, not in "Add an account".
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "musicbrainz",
  label: "MusicBrainz",
  tagline: "Artists' genres, no key needed",
  icon: "music",
  category: "other",
  order: 31_300,
  regions: "*",
  hosts: ["musicbrainz.org"],
  account: false,
  url: "https://musicbrainz.org/ws/2",
  auth: "none",
  connections: [{ id: "open", auth: "none", via: "public", provides: ["genres"] }],
  // It asks for one request a second, with a little room, and a User-Agent naming the app (lib/art.ts sends one).
  capabilities: { genres: { gapMs: 1_100 } },
  scope: "",
  readTools: [],
  recipes: [],
  help: "Athena looks up artists' genres on MusicBrainz, with no key or account. It sends only an artist's name.",
});
