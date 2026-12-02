// Players for links in a note, from providers with no folder of their own. One line each. A provider whose addresses
// are host and path with ids in them takes `from` and `to`:
//   { provider: "example", name: "Example Video", kind: "video", mark: "#5b6cff", frames: ["https://player.example.com"], from: "video.example.com/v/{id}", to: "https://player.example.com/embed/{id}" },
// `frames` are the hosts the player loads from: `npm run sources:index` writes them into netlify.toml's frame-src.
// One that needs more reads the address in players.ts. Fields: lib/sources/types.ts EmbedRule.
import type { EmbedRule } from "../../lib/sources/types";
import { appleMaps, appleMusic, figma, framer, googleMaps, loom, spotify, vimeo, youtube } from "./players";

export const EMBEDS: EmbedRule[] = [
  { provider: "youtube", name: "YouTube", kind: "video", mark: "#e5322d", frames: ["https://www.youtube-nocookie.com"], read: youtube },
  { provider: "vimeo", name: "Vimeo", kind: "video", mark: "#1ab7ea", frames: ["https://player.vimeo.com"], read: vimeo },
  { provider: "loom", name: "Loom", kind: "video", mark: "#625df5", frames: ["https://www.loom.com"], read: loom },
  { provider: "spotify", name: "Spotify", kind: "audio", mark: "#1db954", frames: ["https://open.spotify.com"], read: spotify },
  { provider: "apple-music", name: "Apple Music", kind: "audio", mark: "#fa2d48", frames: ["https://embed.music.apple.com"], read: appleMusic },
  { provider: "google-maps", name: "Google Maps", kind: "map", mark: "#34a853", frames: [], read: googleMaps },
  { provider: "apple-maps", name: "Apple Maps", kind: "map", mark: "#3a8bf5", frames: [], read: appleMaps },
  { provider: "figma", name: "Figma", kind: "canvas", mark: "#a259ff", frames: ["https://embed.figma.com"], read: figma },
  { provider: "framer", name: "Framer", kind: "canvas", site: true, mark: "#0055ff", frames: ["https://*.framer.website", "https://*.framer.app"], read: framer },
];
