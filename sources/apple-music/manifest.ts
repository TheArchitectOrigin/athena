// Apple Music: no account. Apple's data download is read on the device in the owner's zone (sources/apple-music/importer.ts).
import { defineFileSource } from "../../lib/sources/types";
import { appleMusic } from "./player";

export default defineFileSource({
  id: "apple-music",
  label: "Apple Music",
  tagline: "Every song you've played, from your Apple data",
  icon: "music",
  category: "entertainment",
  order: 10_000,
  connections: [{ id: "file", auth: "none", via: "import", provides: ["plays"] }],
  capabilities: { plays: { kinds: ["listened"], yieldsTo: ["lastfm"] } },
  importer: {
    format: "apple_music",
    accepts: { ext: ["zip", "csv"], mime: ["application/zip", "text/csv"] },
    card: {
      name: "Apple Music",
      tagline: "Every song you've played, from your Apple data",
      aliases: "music listening songs artists itunes apple privacy history",
      unit: ["play", "plays"],
      order: 70,
      sample: "A year and a half of listening, with a sample file",
    },
  },
  help: "No sign-in. Request a copy of your data at privacy.apple.com, tick Apple Media Services, and import the zip Apple sends.",
  embeds: [{ provider: "apple-music", name: "Apple Music", kind: "audio", mark: "#fa2d48", frames: ["https://embed.music.apple.com"], read: appleMusic }],
});
