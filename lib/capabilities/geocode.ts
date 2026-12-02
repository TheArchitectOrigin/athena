/**
 * Place search: where an address or a town is (a visit typed by hand, a Place's mini map, the weather for a town
 * Ask names), and, for a source that can, what's at a spot (naming a stop on a day). A service: the owner picks which
 * source does it in Settings → Services (lib/source-settings.ts). Only the words typed, or the spot, are sent: never
 * a Place's name or id. Answers are cached by the callers (lib/places-visits.ts), so each is asked once.
 *
 * Pure: shared by the app, the server and the manifests. The server half is ./geocode.server.ts.
 */

/** What a place-search source says about itself in its manifest. */
export interface GeocodeMeta {
  /** What it finds, shown on Services: "Addresses, towns and the places you stop". */
  about: string;
  /** It names a spot from its coordinates, which Places needs to name a stop. */
  reverse?: true;
  /** Athena searches with it until the owner picks another: the built-in one. */
  default?: true;
  /** It takes over when the built-in one is busy, until the owner picks another backup. */
  backup?: true;
}

/** Somewhere found by name. */
export interface GeoHit {
  lat: number;
  lng: number;
  /** How it reads on its own: "Lisbon, Portugal". */
  label: string;
}

/** What's at a spot. A source fills in what it knows. */
export interface SpotFound {
  /** A venue, park or landmark there. */
  name?: string;
  /** Only an area ("Highgate"), when there's no venue. */
  area?: string;
  town?: string;
  /** "12 Example Street, AB1 2CD, Exampleton". */
  address?: string;
  /** What kind of place it is, in the source's words ("restaurant", "Coffee Shop"); Places reads it into a category. */
  type?: string;
}

/** The source is refusing for now (rate limited, down): try another, or later. Nothing is cached. */
export class GeocodeBusy extends Error {
  constructor(why = "busy") {
    super(why);
    this.name = "GeocodeBusy";
  }
}

/** A hit that's really somewhere: finite, in range. */
export const isGeoHit = (h: unknown): h is GeoHit => {
  const x = h as GeoHit | null;
  return !!x && Number.isFinite(x.lat) && Number.isFinite(x.lng) && Math.abs(x.lat) <= 90 && Math.abs(x.lng) <= 180 && typeof x.label === "string";
};
