// An Overcast export's episodes as Day entries (lib/day-imports.ts has the other imports').
import type { EntryInput } from "../../lib/days";
import type { PodcastDay } from "../../lib/overcast-opml";

export const OVERCAST_SOURCE = "overcast";

export const overcastId = (id: string) => `ep:${id}`;

export function overcastEntries(d: PodcastDay): EntryInput[] {
  return d.episodes.map((e) => ({
    kind: "listened",
    source: OVERCAST_SOURCE,
    external_id: overcastId(e.id),
    title: e.title,
    subtitle: e.show,
    group: e.show,
    ...(e.url ? { url: e.url } : {}),
    ...(e.minutes ? { minutes: e.minutes } : {}),
    ...(e.partial ? { note: "part played" } : {}),
  }));
}
