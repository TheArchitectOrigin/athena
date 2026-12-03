// TMDB's key, read in one place: its own setting (Settings → Services → Maps and artwork, or its page under Services). Server only.
import manifest from "./manifest";

/** Replaceable in tests: the owner's TMDB key (null without one, or once TMDB has refused it), and noting a refusal. */
export const tmdbKeys = {
  key: async (): Promise<string | null> => {
    const { readSourceSettings } = await import("#netlify/lib/source-settings");
    const s = await readSourceSettings(manifest);
    const key = s?.values.api_key;
    return typeof key === "string" && key && s?.state.problem !== "bad_key" ? key : null;
  },
  /** TMDB turned the key away: lookups stop, and Settings asks for a new one. */
  refused: async (): Promise<void> => {
    const { openSourceSettings } = await import("#netlify/lib/source-settings");
    await (await openSourceSettings([manifest])).get(manifest.id)?.settings.note({ problem: "bad_key", refused_at: new Date().toISOString() });
  },
};
