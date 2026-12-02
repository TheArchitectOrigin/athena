// The hourly check: the owner's posts by day (netlify/lib/connectors/activity-recent.ts postsRecent).
import { postsRecent } from "../../netlify/lib/connectors/activity-recent";
import manifest from "./manifest";

export const mastodonRecent = postsRecent(manifest);
