/**
 * The parcels capability: a parcel carrier Athena can build a tracking link for. Pure: the app, the server and the
 * contract kit (parcels.test-kit.ts) all read it. The registry's carriers, for the owner's country, are in
 * lib/carriers.ts.
 *
 * A carrier is a source folder (sources/<id>/manifest.ts) declared with defineCarrier: its name, the words that
 * identify it in an email or a link, the shape of its tracking numbers, its tracking link and the countries it
 * delivers in (the manifest's `regions`, "*" for many). It has no account and isn't in the "Add an account"
 * directory, and Athena never contacts it: the link is built from the number and opened by the owner.
 *
 * Room for later: a live tracker (a source with an account that gives a parcel's status for any carrier) would add a
 * `tracker` entry beside `carrier` under capabilities.parcels, and its server half in parcels.server.ts.
 */
import { defineSource, type SourceManifest } from "../sources/types";

/** What a carrier says under capabilities.parcels.carrier. */
export interface CarrierCapability {
  /** How the owner sees it: "Royal Mail". */
  name: string;
  /** The names it goes by in emails, forms and links, matched against a name cleaned to lower case, a-z, 0-9 and single spaces. */
  aliases: RegExp;
  /** A tracking number only this carrier uses, for guessing the carrier when none is given. Matched against the cleaned number (cleanTrackingNumber). */
  shape?: RegExp;
  /** Its tracking page for a cleaned number. `country` is the owner's ("GB"), or null: for a carrier with a page per country. Pure. */
  link: (number: string, country: string | null) => string;
}

/** What a manifest says under capabilities.parcels. */
export interface ParcelsCapability {
  carrier: CarrierCapability;
}

/** A carrier as the registry reads it: its manifest's capability, with where it delivers and its place in lists. */
export interface Carrier extends CarrierCapability {
  /** The source's id. */
  id: string;
  /** Country codes it delivers in, or "*" for many. */
  regions: "*" | readonly string[];
  order: number;
}

/** Declare a carrier: a source with no account, providing `parcels`. */
export function defineCarrier<const M extends { id: string; order: number; regions: "*" | string[]; carrier: CarrierCapability }>(m: M) {
  const { carrier, ...rest } = m;
  return defineSource({
    ...rest,
    label: carrier.name,
    tagline: `Tracking links for ${carrier.name} parcels`,
    icon: "truck",
    category: "other",
    url: "",
    auth: "none",
    scope: "",
    readTools: [],
    recipes: [],
    hosts: [],
    account: false,
    connections: [{ id: "link", auth: "none", via: "public", provides: ["parcels"] }],
    capabilities: { parcels: { carrier } satisfies ParcelsCapability },
    help: `Athena builds ${carrier.name}'s tracking link from a parcel's tracking number. It never contacts ${carrier.name}.`,
  });
}

/** The carriers in a list of manifests. */
export function carriersIn(manifests: readonly Pick<SourceManifest, "id" | "regions" | "order" | "capabilities">[]): Carrier[] {
  return manifests.flatMap((m) => {
    const c = (m.capabilities.parcels as ParcelsCapability | undefined)?.carrier;
    return c ? [{ ...c, id: m.id, regions: m.regions, order: m.order }] : [];
  });
}

/** The carriers for an owner in `country`: those that deliver there, then those that deliver in many countries, each in order. Others aren't offered. */
export function carriersFor(all: readonly Carrier[], country: string | null): Carrier[] {
  const rank = (c: Carrier) => (c.regions === "*" ? 1 : country && c.regions.includes(country) ? 0 : -1);
  return all
    .filter((c) => rank(c) >= 0)
    .sort((a, b) => rank(a) - rank(b) || a.order - b.order || a.id.localeCompare(b.id));
}

/** "AB 1234 5678 9GB" and "ab123456789gb" are the same number. */
export const cleanTrackingNumber = (raw: string): string => raw.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** A carrier's name as aliases are matched: "Royal Mail Tracked 24" → "royal mail tracked 24". */
export const carrierKey = (name: string): string =>
  name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, "")
    .replace(/\s+/g, " ");

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** What's wrong with a manifest's capabilities.parcels, in words; empty when it's right. */
export function parcelsCapabilityProblems(raw: unknown): string[] {
  if (!isObject(raw)) return ["capabilities.parcels: { carrier }"];
  const out: string[] = [];
  for (const k of Object.keys(raw)) if (k !== "carrier") out.push(`capabilities.parcels: unknown field ${k}`);
  const c = raw.carrier;
  if (!isObject(c)) return [...out, "capabilities.parcels.carrier: { name, aliases, shape?, link }"];
  for (const k of Object.keys(c)) if (!["name", "aliases", "shape", "link"].includes(k)) out.push(`capabilities.parcels.carrier: unknown field ${k}`);
  if (typeof c.name !== "string" || !c.name.trim()) out.push("capabilities.parcels.carrier.name: how the owner sees it");
  if (!(c.aliases instanceof RegExp)) out.push("capabilities.parcels.carrier.aliases: a RegExp for the names it goes by");
  if (c.shape !== undefined && !(c.shape instanceof RegExp)) out.push("capabilities.parcels.carrier.shape: a RegExp for its tracking numbers");
  if (typeof c.link !== "function") out.push("capabilities.parcels.carrier.link: (number, country) => its tracking page");
  return out;
}
