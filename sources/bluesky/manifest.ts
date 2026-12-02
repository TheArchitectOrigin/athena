// Bluesky: the owner's public posts and replies, from Bluesky's public AppView; no sign-in (./adapter.ts).
import { defineSource } from "../../lib/sources/types";

/** Bluesky's public AppView: reads anyone's public posts, no sign-in. */
export const BLUESKY_APPVIEW_URL = "https://public.api.bsky.app";
/** Profile links a Bluesky account may be given as. */
export const BLUESKY_HOSTS = ["bsky.app", "www.bsky.app"];

export default defineSource({
  id: "bluesky",
  label: "Bluesky",
  tagline: "Your posts and replies",
  icon: "chat",
  category: "social",
  order: 670,
  regions: "*",
  hosts: ["public.api.bsky.app"],
  lifeLog: { rule: "Reddit and other social accounts", noteHosts: /(^|\.)bsky\.app$/ },
  url: "",
  urlHint: "https://bsky.app/profile/you.bsky.social",
  auth: "none",
  connections: [{ id: "profile", auth: "none", via: "direct", provides: ["plays"] }],
  capabilities: { plays: { kinds: ["posted"], whole: true, metrics: ["posts_made_day"] } },
  scope: "",
  readTools: ["my_posts"],
  recipes: ["life-log", "plays-watches", "custom"],
  ask: { tools: ["my_posts"], kind: "post", item: (o) => (o.kind === "reply" ? "comment" : "post") },
  glance: { tools: ["my_posts"] },
  activity: "what you posted",
  help: "Paste your profile link or handle. Athena needs no sign-in: it reads the posts and replies anyone can see on your profile, not reposts.",
});
