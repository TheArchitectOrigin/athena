// Bluesky: the owner's public posts and replies, from Bluesky's public AppView; no sign-in (netlify/lib/connectors/bluesky-direct.ts).
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "bluesky",
  label: "Bluesky",
  tagline: "Your posts and replies",
  icon: "chat",
  category: "social",
  order: 670,
  regions: "*",
  hosts: ["public.api.bsky.app"],
  url: "",
  urlHint: "https://bsky.app/profile/you.bsky.social",
  auth: "none",
  connections: [{ id: "profile", auth: "none", via: "direct", provides: ["plays"] }],
  capabilities: { plays: { kinds: ["posted"] } },
  scope: "",
  readTools: ["my_posts"],
  recipes: ["life-log", "plays-watches", "custom"],
  help: "Paste your profile link or handle. Athena needs no sign-in: it reads the posts and replies anyone can see on your profile, not reposts.",
});
