/**
 * A meeting's join link: an https link with a call service's host in it, from each source's `calls` (Zoom's, Google
 * Meet's). Read where an event gives its link only in text (sources/_shared/apple/calendar.ts).
 */
import { SOURCE_MANIFESTS } from "../sources/index";

const hosts = SOURCE_MANIFESTS.flatMap((m) => m.calls ?? []).map((h) => h.replace(/\./g, "\\."));

/** A join link: in a text, its first match is the whole link. */
export const CALL_LINK = new RegExp(`https:\\/\\/[^\\s<>"']*(?:${hosts.join("|")})[^\\s<>"']*`, "i");
