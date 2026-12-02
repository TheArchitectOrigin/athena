/**
 * The metadata capability: what Watch & read learns about a film, a show or a book by its title. Year, running time
 * or pages, genres and themes, as WatchMeta (lib/watch-meta.ts).
 *
 * A source provides it by listing `metadata` under capabilities in its manifest (MetadataMeta: the kinds it knows) and
 * implementing MetadataImplementation in its server module. netlify/lib/watch-enrich.ts asks the sources that know a
 * kind, lowest manifest `order` first, and stops at the first that answers. Pure: shared with the manifests.
 */
import type { WatchMeta } from "../watch-meta";
import type { LookupKit } from "./art";

export const METADATA_KINDS = ["film", "show", "book"] as const;
export type MetadataKind = (typeof METADATA_KINDS)[number];

/** A title to learn about. Only what the item already holds is sent. */
export interface MetadataQuery {
  kind: MetadataKind;
  title: string;
  /** A book's author. */
  author?: string;
  /** The year, when a source already knew it: a better match. */
  year?: number;
}

/** What a manifest says under capabilities.metadata. */
export interface MetadataMeta {
  kinds: MetadataKind[];
}

export interface MetadataImplementation {
  /** False when it can't be asked yet (no key): the next source is asked instead. */
  ready?(): Promise<boolean>;
  /** What it knows, or null when it has no such title. Throws when it can't be reached. */
  about(query: MetadataQuery, kit: LookupKit): Promise<WatchMeta | null>;
}

/** What's wrong with a manifest's capabilities.metadata, in words; empty when it's right. */
export function metadataMetaProblems(raw: unknown): string[] {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return ["capabilities.metadata: { kinds }"];
  const o = raw as Record<string, unknown>;
  const out: string[] = [];
  for (const k of Object.keys(o)) if (k !== "kinds") out.push(`capabilities.metadata: unknown field ${k}`);
  if (!Array.isArray(o.kinds) || !o.kinds.length || !o.kinds.every((k) => (METADATA_KINDS as readonly unknown[]).includes(k))) out.push(`capabilities.metadata.kinds: some of ${METADATA_KINDS.join(", ")}`);
  return out;
}
