// Jellyfin: what the server's administrator watches, read with an API key (./adapter.ts).
import { defineSource } from "../../lib/sources/types";
import { REACHABLE, WATCHED } from "../../lib/presets/media-travel";

export default defineSource({
  id: "jellyfin",
  label: "Jellyfin",
  tagline: "What you watch on your Jellyfin server",
  icon: "tv",
  category: "entertainment",
  order: 700,
  regions: "*",
  // The owner's own server, at the address they give: any public host.
  hosts: ["*"],
  lifeLog: { rule: "Plex, Jellyfin" },
  url: "",
  urlHint: "https://jellyfin.you.com",
  address: { section: "Your server", label: "Address", missing: "Paste your Jellyfin server's address." },
  auth: "token",
  connections: [{ id: "key", auth: "token", via: "direct", provides: ["plays", "library"] }],
  capabilities: { plays: { kinds: ["watched"], whole: true, metrics: ["episodes_watched_day", "films_watched_day"] }, library: { kinds: ["film", "tv"], outOf: 10 } },
  loadsHistory: true,
  scope: "",
  readTools: ["watch_history"],
  recipes: ["life-log", "plays-watches", "custom"],
  ask: { tools: ["watch_history"], kind: "episode", item: (o) => (o.kind === "film" ? "film" : o.kind === "episode" ? "episode" : null) },
  glance: { tools: ["watch_history"] },
  help: `The address you open Jellyfin with away from home. ${REACHABLE}`,
  saves: WATCHED,
  setup: {
    minutes: 1,
    steps: [
      { title: "Open your Jellyfin dashboard", sub: "Signed in as an administrator: Dashboard, then API Keys." },
      { title: "Make a key called Athena", sub: "Choose +, type Athena and copy the key it shows." },
    ],
    paste: { title: "Paste it here" },
    heads_up: "Athena reads only what the server's administrator watches. Anyone else on your server stays private.",
  },
  app: { keyShape: { test: /^[a-f0-9]{32}$/i, hint: "Jellyfin keys are 32 letters and numbers." } },
});
