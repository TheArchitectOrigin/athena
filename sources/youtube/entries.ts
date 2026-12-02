// A YouTube Takeout day as Day entries (lib/day-imports.ts has the other imports').
import type { EntryInput } from "../../lib/days";
import type { TakeoutDay } from "../../lib/youtube-takeout";

export const YOUTUBE_SOURCE = "youtube";

export const youtubeUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;

export const youtubeId = (day: string, videoId: string) => `${day}:${videoId}`;

export function youtubeEntries(d: TakeoutDay): EntryInput[] {
  return d.videos.map((v) => ({
    kind: v.music ? "listened" : "watched",
    source: v.music ? "youtube_music" : YOUTUBE_SOURCE,
    external_id: youtubeId(d.day, v.id),
    title: v.title || "A video that's no longer on YouTube",
    ...(v.channel ? { subtitle: v.channel } : {}),
    url: youtubeUrl(v.id),
    ...(v.count > 1 ? { count: v.count } : {}),
    ...(v.music && v.channel ? { group: v.channel } : {}),
  }));
}
