// Reddit: the owner's own posts, comments, saves and upvotes, signed in with their own Reddit app (./adapter.ts).
import { defineSource } from "../../lib/sources/types";

export const REDDIT_API_URL = "https://oauth.reddit.com";
/** Read-only: who you are, your own history (posts, comments, saved, upvoted), and reading posts. No messages, no voting, no posting. */
export const REDDIT_SCOPE = "identity history read";

export default defineSource({
  id: "reddit",
  label: "Reddit",
  tagline: "Your posts, comments and saves",
  icon: "chat",
  category: "social",
  order: 540,
  regions: "*",
  hosts: ["oauth.reddit.com", "www.reddit.com"],
  lifeLog: { step: { order: 220, text: "Reddit and other social accounts: what the owner posted, commented on or saved: the post title, the community as subtitle, a link. Never another person's username, and never the text of someone else's post or comment. Reddit: my_posts and my_comments with date for that day (posted). my_saved and my_upvoted have no dates: read the first page and save each item on today (saved); one already saved keeps its earlier day. An item marked nsfw: true is \"Saved a post in r/…\" as its title, with no link and nothing else. Bluesky, Mastodon: my_posts with date for that day. One posted entry per post: title = the owner's first words (about 80 characters), url = its link; a reply is titled \"Replied\" plus their first words, with no name; a quote post \"Quoted a post\"; a post with a content_warning has only the warning as its title. On a busy day (more than 10 posts), one posted entry with count = the posts (\"12 posts on Bluesky\") plus entries for the 3 with the most likes. \"posts_made_day\" counts these with Reddit's posts and comments." }, rule: "Reddit and other social accounts", noteHosts: /(^|\.)reddit\.com$/ },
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
