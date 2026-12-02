// TMDB's key, read in one place: Settings → Maps and artwork keeps it for now (lib/art-settings.ts). Server only.

/** Replaceable in tests: the owner's TMDB key, or null when there's none. */
export const tmdbKeys = { key: async (): Promise<string | null> => (await import("../../lib/art-settings")).tmdbKey() };
