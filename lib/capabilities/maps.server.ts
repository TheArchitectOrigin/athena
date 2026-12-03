/**
 * Map tiles, the server half: every source whose connections provide "map.tiles" hands defineServer one of these,
 * and lib/static-map.ts draws with whichever the owner picked (netlify/lib/source-settings.ts useService). A keyed
 * source's settings take tileKeySettings(): a new key draws the sample map before it's kept.
 */
import type { OpenSettings, SettingsServer } from "#netlify/lib/source-settings";
import type { MapTheme } from "./maps";

export interface MapTilesImplementation {
  /** The only host its tiles come from. */
  host: string;
  /** Its light and dark styles. */
  styles: Record<MapTheme, string>;
  /** The credit drawn under every map. */
  attribution: string;
  /** A 512-pixel (@2x) tile on the 256 grid. Only z, x, y and the key go in it. Null without a key. */
  tile(s: OpenSettings, style: string, z: number, x: number, y: number): string | null;
}

declare module "#netlify/lib/sources" {
  interface CapabilityImplementations {
    "map.tiles": MapTilesImplementation;
  }
}

/** A refusal the settings routes pass on as it is: its words, its status and why. */
class TileKeyProblem extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly problem: "bad_key" | "unreachable",
  ) {
    super(message);
  }
}

/** Where a tile key was sealed before map tiles were a service: Settings → Services → Maps and artwork's own row. */
export const LEGACY_TILE_KEY = "settings\nmaps-art\ntiles";

/**
 * Settings for a source with a tile key: a new key draws the sample map in both themes (kept for Settings to show)
 * and is only saved when that works. A refused key comes back as the source's problem, so Services says so.
 */
export function tileKeySettings(label: string, impl: MapTilesImplementation): SettingsServer {
  return {
    legacy: { api_key: LEGACY_TILE_KEY },
    async check(next, changed) {
      if (!changed.has("api_key")) return;
      const { checkTiles } = await import("../static-map");
      const tried = await checkTiles({ id: next.id, impl, settings: next });
      if (!tried.ok)
        throw tried.reason === "rejected"
          ? new TileKeyProblem(`${label} didn't accept that key. Copy it again from your ${label} account.`, 400, "bad_key")
          : new TileKeyProblem(`Couldn't reach ${label}. Try again in a minute.`, 502, "unreachable");
      const now = new Date().toISOString();
      return { state: { problem: null, refused_at: null, checked_at: now, connected_at: now } };
    },
  };
}
