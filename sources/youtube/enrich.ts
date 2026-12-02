// YouTube's part of filling in Watch & read's details (netlify/lib/watch-enrich.ts): its videos, and the playlists they were saved to.
import { getConnectorWithSecrets, listConnectors } from "../../lib/connectors";
import { q } from "../../lib/db";
import type { YtVideo } from "../../netlify/lib/watch-enrich";

/** The videos by id, from the connected YouTube account; null when none is connected. */
export async function youtubeVideos(ids: string[]): Promise<YtVideo[] | null> {
  const found = (await listConnectors()).find((c) => c.provider === "youtube" && c.status === "connected");
  const account = found ? await getConnectorWithSecrets(found.id) : null;
  if (!account?.secrets.tokens) return null;
  // Loaded here: the connector code is heavy, and most loads have nothing to ask.
  const { youtubeGet } = await import("./adapter");
  const get = youtubeGet(account.connector, account.secrets);
  const r = await get<{ items?: YtVideo[] }>("/videos", { part: "snippet,contentDetails,topicDetails", id: ids.join(","), maxResults: 50 });
  return r.items ?? [];
}

/** Saved videos with the playlist they went to. */
export const youtubeSaves = () => q<{ url: string | null; grp: string | null }>(`SELECT url, grp FROM day_entries WHERE source = 'youtube' AND kind = 'saved' AND grp IS NOT NULL AND archived_at IS NULL`);
