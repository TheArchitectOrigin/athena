/**
 * What lib/watch-read-sync.ts reads from the registry for the `library` capability: each source's rating scale and
 * how to read its links. Pure: manifests only.
 */
import { SOURCE_MANIFESTS } from "../../sources/index";
import { storageKeyOf } from "../sources/types";
import { stars, SYNC_KINDS, type LibraryMeta } from "./library";

const LIBRARY = SOURCE_MANIFESTS.filter((m) => m.capabilities.library);

/** The library entry for a source value (a storage key, or one of a source's `writes`). */
function metaFor(source: string): LibraryMeta | undefined {
  for (const m of LIBRARY) {
    const meta = m.capabilities.library!;
    if (storageKeyOf(m.id) === source || meta.writes?.[source]) return meta;
  }
  return undefined;
}

/** The sources whose titles are only videos (library kinds ["video"]): their watched entries aren't films or shows. */
export const VIDEO_SOURCES: readonly string[] = LIBRARY.filter((m) => m.capabilities.library!.kinds?.every((k) => k === "video")).map((m) => storageKeyOf(m.id));

/** What Something to watch tonight calls a source's queued titles, when it says. */
export const watchlistName = (source: string | null): string | undefined => (source ? metaFor(source)?.watchlist : undefined);

/** Every source value Watch & read takes. */
export const WATCH_READ_SOURCES: readonly string[] = LIBRARY.flatMap((m) => [storageKeyOf(m.id), ...Object.keys(m.capabilities.library!.writes ?? {})]);

/** The sources a collection run may name: the ones that send films, shows or books, not only videos. */
export const SYNC_SOURCES = LIBRARY.filter((m) => !m.capabilities.library!.kinds || m.capabilities.library!.kinds.some((k) => (SYNC_KINDS as readonly string[]).includes(k)))
  .flatMap((m) => [storageKeyOf(m.id), ...Object.keys(m.capabilities.library!.writes ?? {})])
  .sort() as unknown as readonly [string, ...string[]];

/** A rating as stars, on the source's own scale (its manifest's `outOf`, 5 by default). */
export const toStars = (source: string, raw: number | string | undefined | null): number | undefined => stars(raw, metaFor(source)?.outOf ?? 5);

/** The service whose title links are on this host ("trakt.tv" is Trakt's), by its manifest's library links. */
export const linkService = (host: string): string | undefined => LIBRARY.find((m) => m.capabilities.library!.links?.hosts.includes(host))?.label;

function parsed(url: string | undefined): { host: string; parts: string[] } | undefined {
  if (!url) return undefined;
  try {
    const u = new URL(url);
    return { host: u.hostname.toLowerCase().replace(/^(www|m)\./, ""), parts: u.pathname.split("/").filter(Boolean) };
  } catch {
    return undefined;
  }
}

/** The source's own id for the title, from its link: the film, show or book, not the owner's diary page or episode. */
export function linkKey(url: string | undefined): string | undefined {
  const p = parsed(url);
  if (!p) return undefined;
  for (const m of LIBRARY) {
    const links = m.capabilities.library!.links;
    if (links?.hosts.includes(p.host)) return links.key(p.parts);
  }
  return undefined;
}

/** A link to the title itself: an episode's link becomes its show's, where the source says how. */
export function titleLink(url: string): string {
  const p = parsed(url);
  if (!p) return url;
  for (const m of LIBRARY) {
    const links = m.capabilities.library!.links;
    if (links?.title && links.hosts.includes(p.host)) return links.title(url);
  }
  return url;
}
