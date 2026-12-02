// What a saved link is from its address, for sites with no folder of their own. One line each: the host (without
// www., m. or mobile.; a RegExp for several), the path and what it is:
//   { host: "example.com", path: /^\/books\//, type: "book" },
// `fact` reads the path's first group as an IMDb id or an ISBN. An address that needs more is read by a function
// below. Fields: lib/sources/types.ts SavedKindRule. The first line that matches wins.
import type { Detected } from "../../lib/saved-kinds";
import type { SavedKindRule } from "../../lib/sources/types";

/** A map's place, named from a Google Maps place path or an Apple Maps search. */
function mapPlace(url: URL): Detected {
  const place = url.pathname.match(/\/maps\/place\/([^/@]+)/)?.[1];
  let name: string | undefined;
  try {
    const raw = place ? decodeURIComponent(place.replace(/\+/g, " ")) : url.hostname.replace(/^www\./, "") === "maps.apple.com" ? url.searchParams.get("q") : null;
    name = raw?.replace(/\s+/g, " ").trim() || undefined;
  } catch {
    name = undefined;
  }
  return { type: "place", facts: name ? { name } : {} };
}

const AMAZON = /^amazon\.[a-z.]+$/;
const ASIN = /\/(?:dp|gp\/product)\/([0-9A-Z]{10})/i;
const BOOKSHOP = /(^|\.)bookshop\.org$/;

export const SAVED_KINDS: SavedKindRule[] = [
  { host: /(^|\.)google\.[a-z.]+$/, path: /^\/maps\b/, read: mapPlace },
  { host: "maps.google.com", read: mapPlace },
  { host: "maps.app.goo.gl", read: mapPlace },
  { host: "goo.gl", path: /^\/maps/, read: mapPlace },
  { host: "maps.apple.com", read: mapPlace },
  { host: "openstreetmap.org", path: /\/(node|way)\//, read: mapPlace },
  { host: "goodreads.com", path: /^\/book\/show\//, type: "book" },
  { host: "openlibrary.org", path: /^\/(works|books)\//, type: "book" },
  { host: BOOKSHOP, path: /^\/(?:p\/)?books?\/(?:.*?\/)?(\d{13})(?:\/|$)/, type: "book", fact: "isbn" },
  { host: BOOKSHOP, path: /^\/(p\/)?books?\//, type: "book" },
  // A book's ASIN is its ISBN-10; other products have B0… ASINs.
  { host: AMAZON, path: ASIN, type: "book", fact: "isbn" },
  { host: AMAZON, path: ASIN, type: "product", facts: { shop: "Amazon" } },
  { host: "imdb.com", path: /^\/title\/(tt\d{5,10})/, type: "film", fact: "imdb" },
  { host: "letterboxd.com", path: /^\/film\//, type: "film" },
  { host: "themoviedb.org", path: /^\/movie\//, type: "film" },
  { host: "themoviedb.org", path: /^\/tv\//, type: "show" },
  { host: "netflix.com", path: /^\/(\w{2}(-\w{2})?\/)?title\//, type: "show" },
  { host: "youtube.com", path: /^\/(watch|shorts\/)/, type: "video" },
  { host: "youtu.be", type: "video" },
  { host: "vimeo.com", path: /^\/\d+/, type: "video" },
];
