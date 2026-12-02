// Reddit: the owner's own posts, comments, saves and upvotes, signed in with their own Reddit app (./adapter.ts).
import { defineSource } from "../../lib/sources/types";
import { REDDIT_API_URL, REDDIT_SCOPE } from "../../lib/presets/api-b";

export default defineSource({
  id: "reddit",
  label: "Reddit",
  tagline: "Your posts, comments and saves",
  icon: "chat",
  category: "social",
  order: 540,
  regions: "*",
  hosts: ["oauth.reddit.com", "www.reddit.com"],
  lifeLog: { rule: "Reddit and other social accounts", noteHosts: /(^|\.)reddit\.com$/ },
  url: REDDIT_API_URL,
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "direct", provides: ["plays"] }],
  capabilities: { plays: { kinds: ["posted", "saved"], whole: true, metrics: ["posts_made_day"] } },
  scope: REDDIT_SCOPE,
  needsOwnClient: true,
  ownClientLabel: "Reddit",
  clientIdHint: "Under your app's name",
  readTools: ["my_posts", "my_comments", "my_saved", "my_upvoted"],
  recipes: ["life-log", "plays-watches", "custom"],
  ask: { tools: ["my_posts", "my_comments", "my_saved", "my_upvoted"], kind: "post", item: (o) => (o.kind === "comment" ? "comment" : o.kind === "post" ? "post" : null), hidesNsfw: true },
  activity: "what you posted and saved",
  help: "Make a Reddit app once, free. At reddit.com/prefs/apps choose Create app, pick web app, name it Athena and paste the redirect URI above. Copy the code under the app's name into Client ID, and the secret into Secret. Reddit now checks new apps by hand, so it may take a few weeks before sign-in works. Athena reads only your own posts, comments, saves and upvotes. It never opens your messages.",
  app: { clientGuide: { minutes: 2, steps: [{ title: "Make a Reddit app", sub: "Choose Create app, then web app. Name it Athena and paste this as the redirect URI.", open: "https://www.reddit.com/prefs/apps", copy: "redirect" }, { title: "Paste the code under the app's name, and its secret", fields: "both" }], heads_up: "Reddit checks new apps by hand, so sign-in may not work for a few weeks." } },
});
