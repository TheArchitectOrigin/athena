// Mastodon: the owner's posts and replies on any server, with a read-only access token (./adapter.ts).
import { defineSource } from "../../lib/sources/types";

/** The only Mastodon permission Athena asks for. */
export const MASTODON_SCOPE = "read";

export default defineSource({
  id: "mastodon",
  label: "Mastodon",
  tagline: "Your posts, on any server",
  icon: "chat",
  category: "social",
  order: 680,
  regions: "*",
  // The owner's own server, named by their profile link: any public host.
  hosts: ["*"],
  lifeLog: { rule: "Reddit and other social accounts" },
  url: "",
  urlHint: "https://mastodon.social/@you",
  auth: "token",
  connections: [{ id: "key", auth: "token", via: "direct", provides: ["plays"] }],
  capabilities: { plays: { kinds: ["posted"], whole: true, metrics: ["posts_made_day"] } },
  scope: MASTODON_SCOPE,
  readTools: ["my_posts"],
  recipes: ["life-log", "plays-watches", "custom"],
  ask: { tools: ["my_posts"], kind: "post", item: (o) => (o.kind === "reply" ? "comment" : "post") },
  glance: { tools: ["my_posts"] },
  activity: "what you posted",
  help: "Your profile link tells Athena which server you're on. It reads your own posts and replies, not boosts or private mentions.",
  app: { keyGuide: { steps: [{ title: "Make an app on your server", sub: "Under Preferences, then Development. Name it Athena.", openOn: "/settings/applications/new" }, { title: "Paste its access token", sub: "Open the app and copy Your access token.", fields: "key" }], heads_up: "Tick only read when you make the app, so its token can't post for you." } },
});
