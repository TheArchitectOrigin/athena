// YouTube's hourly check (netlify/lib/connectors/media-recent.ts).
import { ServiceError } from "../../netlify/lib/connectors/feeds-shared";
import type { RecentSync } from "../../netlify/lib/connectors/media-sync";
import { fullRead, SIX_HOURS, untilSeen } from "../../netlify/lib/connectors/media-recent";

/** YouTube: liked videos hourly; videos added to the owner's playlists and new subscriptions every 6 hours (each is a whole read). */
export const youtubeRecent: RecentSync = {
  source: "youtube",
  tools: ["list_liked_videos", "list_playlists", "list_playlist_videos", "list_subscriptions"],
  async open(connector, secrets, ctx) {
    if (!secrets.tokens) throw new ServiceError("youtube", 401, "Not signed in yet", true);
    const { youtubeGet } = await import("./adapter");
    const { youtubeStreams } = await import("./backfill");
    const get = youtubeGet(connector, secrets);
    const me = await get<{ items?: Array<{ contentDetails?: { relatedPlaylists?: { likes?: string } } }> }>("/channels", { part: "contentDetails", mine: "true" });
    const streams = youtubeStreams(get, me.items?.[0]?.contentDetails?.relatedPlaylists?.likes || "LL", ctx.tz);
    return [untilSeen(streams.find((s) => s.id === "likes")!), fullRead(streams.find((s) => s.id === "playlists")!, { everyMs: SIX_HOURS, maxPages: 40 }), fullRead(streams.find((s) => s.id === "subscriptions")!, { everyMs: SIX_HOURS })];
  },
};
