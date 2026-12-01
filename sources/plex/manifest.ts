// Plex: what the owner watches on their Plex server, found through plex.tv with their Plex token (netlify/lib/connectors/plex-direct.ts).
import { defineSource } from "../../lib/sources/types";
import { PLEX_DIRECTORY_URL, REACHABLE, WATCHED } from "../../lib/presets/media-travel";

export default defineSource({
  id: "plex",
  label: "Plex",
  tagline: "What you watch on your Plex server",
  icon: "tv",
  category: "entertainment",
  order: 690,
  regions: "*",
  // plex.tv's directory, then the owner's own server: any public host.
  hosts: ["clients.plex.tv", "*"],
  url: PLEX_DIRECTORY_URL,
  auth: "token",
  connections: [{ id: "key", auth: "token", via: "direct", provides: ["plays", "library"] }],
  capabilities: { plays: { kinds: ["watched"] }, library: {} },
  loadsHistory: true,
  scope: "",
  readTools: ["watch_history"],
  recipes: ["life-log", "plays-watches", "custom"],
  help: `Paste your Plex key and Athena finds your server. ${REACHABLE}`,
  saves: WATCHED,
  setup: {
    minutes: 2,
    steps: [
      { title: "Open Plex in your browser", sub: "Sign in, then open any film or episode in your library.", open: "https://app.plex.tv/desktop" },
      { title: "Get Info, then View XML", sub: "From the ⋯ menu. A page of code opens in a new tab." },
      { title: "Copy that page's address", sub: "All of it, from the address bar. Athena finds your key in it." },
    ],
    paste: { title: "Paste it here" },
    heads_up: `${REACHABLE} In Plex, Settings, then Remote Access should say Fully accessible outside your network.`,
  },
});
