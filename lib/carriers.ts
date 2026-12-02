/**
 * Tracking links for a parcel: the carrier's own page, built from the carrier and the tracking number when the email
 * (or the owner) gave no link. Pure, shared by the server and the PWA. Athena only builds the link; it never fetches
 * anything from a carrier.
 *
 * Carriers are sources (sources/<id>/, lib/capabilities/parcels.ts). The owner's are those that deliver in their
 * country (lib/region.ts), then those that deliver in many. Tests pass their own manifests.
 */

import { SOURCE_MANIFESTS } from "../sources/index";
import { ownerRegion, FALLBACK_COUNTRY } from "./region";
import { carrierKey, carriersFor, carriersIn, cleanTrackingNumber, type Carrier } from "./capabilities/parcels";
import type { SourceManifest } from "./sources/types";

export type { Carrier };
export { cleanTrackingNumber };

type Manifests = readonly Pick<SourceManifest, "id" | "regions" | "order" | "capabilities">[];

const REGISTERED = carriersIn(SOURCE_MANIFESTS);
const every = (from?: Manifests): readonly Carrier[] => (from ? carriersIn(from) : REGISTERED);

/** The owner's country: their Region answer's, else the fallback's, as regionPack() reads it. */
const ownerCountry = (): string => ownerRegion()?.country ?? FALLBACK_COUNTRY;

/** The owner's country's carriers first, then the ones that deliver in many countries. */
export function carriers(from?: Manifests): readonly Carrier[] {
  return carriersFor(every(from), ownerCountry());
}

/** Three carriers the owner would know, quoted for a tool's description: "\"Royal Mail\", \"DPD\", \"Evri\"." */
export function carrierExamples(): string {
  return `${carrierNames()
    .map((n) => `"${n}"`)
    .join(", ")}.`;
}

/** The names of three carriers the owner would know: ["Royal Mail", "DPD", "Evri"]. */
export function carrierNames(): string[] {
  return carriers()
    .slice(0, 3)
    .map((c) => c.name);
}

/** The carrier a name means: "Royal Mail Tracked 24", "DPD Local", "Hermes", "Amazon Logistics". */
export function carrierNamed(name: string, from?: Manifests): Carrier | null {
  const key = carrierKey(name);
  if (!key) return null;
  // A carrier named outright is that carrier, wherever it delivers.
  return carriers(from).find((c) => c.aliases.test(key)) ?? every(from).find((c) => c.aliases.test(key)) ?? null;
}

/** The carrier a tracking number can only belong to, or null when it could be several. */
export function carrierFromNumber(number: string, from?: Manifests): Carrier | null {
  const n = cleanTrackingNumber(number);
  if (!n) return null;
  return carriers(from).find((c) => c.shape?.test(n)) ?? null;
}

/** An http(s) web address, or null. */
function webLink(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    return (u.protocol === "https:" || u.protocol === "http:") && u.hostname.includes(".") ? u.toString() : null;
  } catch {
    return null;
  }
}

export interface TrackingLink {
  url: string;
  /** The carrier's name for the button ("Track with Royal Mail"), or "" when the link is the email's own and the carrier isn't known. */
  carrier: string;
  /** Built here from the carrier and number, rather than given. */
  built: boolean;
}

/**
 * Where Track goes: the link the email (or the owner) gave, else one built from the carrier and tracking number, else
 * one built from a number only one carrier uses. null when there's nothing to open.
 */
export function trackingLink(p: { carrier?: string; tracking_number?: string; tracking_url?: string }, from?: Manifests): TrackingLink | null {
  const named = carrierNamed(p.carrier ?? "", from);
  const given = webLink(p.tracking_url ?? "");
  if (given) return { url: given, carrier: named?.name ?? (p.carrier ?? "").trim(), built: false };
  const number = cleanTrackingNumber(p.tracking_number ?? "");
  if (!number) return null;
  const carrier = named ?? ((p.carrier ?? "").trim() ? null : carrierFromNumber(number, from));
  return carrier ? { url: carrier.link(number, ownerCountry()), carrier: carrier.name, built: true } : null;
}
