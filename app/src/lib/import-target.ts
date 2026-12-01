/**
 * Where a file import goes and the zone it's read in. Every import posts to one route, /api/import/:source
 * (netlify/lib/days/import-route.ts); its GET says the owner's time zone and today, so a file is read into the days it
 * was in Athena, not the days on this device's clock.
 */
import { SOURCE_MANIFESTS } from "../../../sources/index";

/** A source's import, for `request`: `/import/<source>`, with the account an attached import is for. */
export const importPath = (source: string, account?: string) => `/import/${encodeURIComponent(source)}${account ? `?account=${encodeURIComponent(account)}` : ""}`;

/** The source a file format belongs to (its manifest's `importer.format`). */
export function sourceOfFormat(format: string): string {
  const m = SOURCE_MANIFESTS.find((x) => x.importer?.format === format);
  if (!m) throw new Error(`No source imports ${format}`);
  return m.id;
}

const deviceToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** The owner's zone and today from the import's GET; this device's when the server couldn't be asked (offline, sample mode). */
export function readZone(t: { tz?: string; today?: string } | null | undefined): { tz: string; today: string } {
  if (t?.tz && t.today) return { tz: t.tz, today: t.today };
  return { tz: Intl.DateTimeFormat().resolvedOptions().timeZone, today: deviceToday() };
}
