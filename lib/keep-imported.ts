import { keepBooks } from "../sources/goodreads/csv";
import { keepNetflix } from "../sources/netflix/csv";
import { keepVideos } from "../sources/youtube/takeout";
import { keepPlaces } from "./places-line";

/**
 * Each import's own part of a day note, put back when a Life log run
 * rewrites the day: (previous, next) → next with that import's lines from
 * previous. Goodreads first (its lines sit under Read, mid-note), then
 * Netflix (under Watched), then YouTube (its sections go last), then Places
 * (its section goes on top, lib/places-line.ts).
 */
const IMPORTS: Array<(previous: string, next: string) => string> = [keepBooks, keepNetflix, keepVideos, keepPlaces];

/**
 * What a Life log run saves for a day, with what every import wrote in the
 * note it replaces put back. A note no import touched is saved exactly as
 * the run wrote it.
 */
export function keepImported(previous: string, next: string): string {
  return IMPORTS.reduce((body, keep) => keep(previous, body), next);
}
