// A BBC iPlayer download's programmes as Day entries (lib/day-imports.ts has the other imports').
import type { EntryInput } from "../../lib/days";
import type { WatchDay } from "../../lib/iplayer-export";
import manifest from "./manifest";

/** The Day entries' source: this source's id. */
export const IPLAYER_SOURCE = manifest.id;

export const iplayerId = (day: string, key: string) => `${day}:${key}`;
export const iplayerUrl = (pid: string) => (/^[bmpw][0-9a-z]{7}$/.test(pid) ? `https://www.bbc.co.uk/iplayer/episode/${pid}` : undefined);

export function iplayerEntries(d: WatchDay): EntryInput[] {
  return d.programmes.map((p) => {
    const url = iplayerUrl(p.key);
    return {
      kind: "watched",
      source: IPLAYER_SOURCE,
      external_id: iplayerId(d.day, p.key),
      title: p.title,
      ...(p.episode ? { subtitle: [p.series, p.episode].filter(Boolean).join(" · "), group: p.title } : {}),
      ...(url ? { url } : {}),
      ...(p.minutes ? { minutes: p.minutes } : {}),
    };
  });
}
