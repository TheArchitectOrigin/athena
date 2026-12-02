/**
 * Station names in Great Britain reduced to the words that tell them apart, so "LONDON KINGS X", "King's Cross" and
 * "Kings Cross St. Pancras" can be looked up in a table. Shared by National Rail's CRS table
 * (sources/national-rail/stations.ts) and TfL's lines at each station (sources/tfl/lines.ts). Pure.
 */

/** A station name reduced to the words that tell it apart. */
export function stationKey(raw: string): string {
  return ` ${raw.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")} `
    .replace(/&/g, " and ")
    .replace(/['’`.]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/ saint /g, " st ")
    .replace(/ street /g, " st ")
    .replace(/ (?:intl|int) /g, " international ")
    .replace(/ x /g, " cross ")
    .replace(/ bham /g, " birmingham ")
    .replace(/ (?:pkwy|pky) /g, " parkway ")
    .replace(/ (?:jn|jct|jcn) /g, " junction ")
    .replace(/ rd /g, " road ")
    .replace(/ (?:rail|railway|train|trains|station|stn|national rail|mainline|nr) /g, " ")
    .replace(/ (?:rail|railway|station|stn) /g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The same key without a leading "london". */
export const withoutLondon = (k: string) => k.replace(/^london /, "");
