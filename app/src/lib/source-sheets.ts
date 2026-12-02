// A source's own sheet (sources/<id>/sheet.ts, listed in sources/sheets.ts), opened by its id: a file import, with the
// account it runs against when it has one (Netflix, YouTube, Goodreads). Nothing here names a service.
import { SOURCE_SHEETS } from "../../../sources/sheets";
import { SOURCE_MANIFESTS } from "../../../sources/index";
import type { CapabilityId, SourceManifest } from "../../../lib/sources/types";
import type { Connector } from "../types";

/** Open the source's sheet; false when it has none. */
export function openSourceSheet(id: string, changed?: () => void, account?: Connector): boolean {
  const sheet = SOURCE_SHEETS[id];
  if (sheet) void sheet().then((m) => m.default(changed, account));
  return !!sheet;
}

/** The source with no account whose file gives this capability, and has a sheet to import it (places: Google Maps Timeline). */
export function fileSourceFor(capability: CapabilityId): SourceManifest | undefined {
  return SOURCE_MANIFESTS.find((m) => m.account === false && !!SOURCE_SHEETS[m.id] && m.connections.some((c) => (c.provides as readonly string[]).includes(capability)));
}
