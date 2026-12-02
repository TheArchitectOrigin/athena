// A Netflix viewing-history day as Day entries (lib/day-imports.ts has the other imports').
import type { EntryInput } from "../../lib/days";
import { titleKey } from "../../lib/title-key";
import { episodeHash, type NetflixDay } from "./csv";

export const NETFLIX_SOURCE = "netflix";

export const netflixUrl = (title: string) => `https://www.netflix.com/search?q=${encodeURIComponent(title)}`;

export const netflixEpisodeId = (day: string, show: string, season: string, episode: string) => `${day}:${episodeHash(show, season, episode)}`;

export const netflixFilmId = (day: string, title: string) => `${day}:film:${titleKey(title)}`;

export function netflixEntries(d: NetflixDay): EntryInput[] {
  return d.watched.flatMap((w): EntryInput[] => {
    if (!w.episodes) return [{ kind: "watched", source: NETFLIX_SOURCE, external_id: netflixFilmId(d.day, w.title), title: w.title, url: netflixUrl(w.title) }];
    const season = w.season ?? "";
    return w.episodes.map((ep) => ({
      kind: "watched",
      source: NETFLIX_SOURCE,
      external_id: netflixEpisodeId(d.day, w.title, season, ep),
      title: w.title,
      ...(season || ep ? { subtitle: [season, ep].filter(Boolean).join(" · ") } : {}),
      url: netflixUrl(w.title),
      group: w.title,
    }));
  });
}
