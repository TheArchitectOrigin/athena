/**
 * What the drivers of `plays`, `library` and `habits` read from the registry (sources/index.ts) in place of lists of
 * providers: who writes what, the music order, the daily counts, the names Days shows, how Ask reads an account and
 * the pre-check's glance. Pure: manifests only, shared by the app and the server.
 */
import { SOURCE_MANIFESTS } from "../../sources/index";
import { storageKeyOf, type AskMeta, type GlanceMeta, type SourceManifest } from "../sources/types";
import { playSources, type PlayMetric } from "./plays";
import { librarySources } from "./library";

const byId = new Map(SOURCE_MANIFESTS.map((m) => [m.id, m]));
const byKey = new Map(SOURCE_MANIFESTS.map((m) => [storageKeyOf(m.id), m]));

/** A source's manifest by its id or its storage key. */
export const manifestOf = (idOrKey: string): SourceManifest | undefined => byId.get(idOrKey) ?? byKey.get(idOrKey);

/** Every source that provides plays. */
export const PLAYS_SOURCES: readonly SourceManifest[] = SOURCE_MANIFESTS.filter((m) => m.capabilities.plays);

/** The `day_entries.source` values that make a daily count, from every manifest that lists it. */
export function metricSources(metric: PlayMetric): string[] {
  return PLAYS_SOURCES.filter((m) => m.capabilities.plays?.metrics?.includes(metric)).map((m) => storageKeyOf(m.id));
}

/** Music sources best first (Last.fm, then ListenBrainz, then Spotify): in one Life log, music comes from the first. */
export const MUSIC_ORDER: readonly string[] = PLAYS_SOURCES.filter((m) => m.capabilities.plays?.music !== undefined)
  .sort((a, b) => a.capabilities.plays!.music! - b.capabilities.plays!.music!)
  .map((m) => m.id);

/** Does the hourly check write everything the Life log would for this source? */
/** The `day_entries.source` of each source whose listened entries are podcasts (PlaysMeta.podcasts). */
export const PODCAST_SOURCES: readonly string[] = PLAYS_SOURCES.filter((m) => m.capabilities.plays?.podcasts).map((m) => storageKeyOf(m.id));

export const writesWhole = (source: string): boolean => !!(manifestOf(source)?.capabilities.plays?.whole || manifestOf(source)?.capabilities.habits?.whole);

/** The name Days shows for an entry's source: a source's label, or the name it gives one of its `writes`. */
export function entrySourceName(source: string): string | undefined {
  const m = manifestOf(source);
  if (m) return m.entryName ?? m.label;
  for (const x of SOURCE_MANIFESTS) {
    const name = x.capabilities.plays?.writes?.[source] ?? x.capabilities.library?.writes?.[source];
    if (name) return name;
  }
  return undefined;
}

/** Every `day_entries.source` a plays source writes. */
export const allPlaySources = (): string[] => PLAYS_SOURCES.flatMap((m) => playSources(storageKeyOf(m.id), m.capabilities.plays));

/** Every source value Watch & read takes, with the sources that send only from a history load (videos) last. */
export const LIBRARY_SOURCES: readonly string[] = SOURCE_MANIFESTS.filter((m) => m.capabilities.library).flatMap((m) => librarySources(storageKeyOf(m.id), m.capabilities.library));

/** How Ask reads a source's account. */
export const askOf = (provider: string): AskMeta | undefined => manifestOf(provider)?.ask;

/** The pre-check's glance at a Life log account. */
export const glanceOf = (provider: string): GlanceMeta | undefined => manifestOf(provider)?.glance;

/** What Your activity reads from a source, as its offer says it. */
export const activityOf = (provider: string): string | undefined => manifestOf(provider)?.activity;
