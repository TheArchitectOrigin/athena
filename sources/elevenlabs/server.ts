// ElevenLabs' server half: its settings (the key checked before it's kept, the voice list, this month's credits) and
// both voice services, each call made with the owner's key (./api.ts). A key ElevenLabs refuses is noted as the
// source's problem, so Services and its page say so until it works again.
import { AthenaInputError } from "../../lib/db";
import { defineServer } from "../../netlify/lib/sources";
import type { OpenSettings } from "../../netlify/lib/source-settings";
import manifest from "./manifest";
import {
  defaultVoice,
  ElevenLabsError,
  fetchUsage,
  LISTEN_SAMPLE_RATE,
  listenUrl,
  listVoices,
  singleUseToken,
  speak,
  SPEECH_SAMPLE_RATE,
  transcribeRecording,
  warmSpeech,
} from "./api";

const key = (s: OpenSettings): string => {
  const k = s.values.api_key;
  if (typeof k !== "string" || !k) throw new ElevenLabsError("bad_key", "Add your ElevenLabs key in Settings → Services first.");
  return k;
};

/** Run a call, noting a refused key, and clearing that note once a call works again. */
async function noting<T>(s: OpenSettings, run: () => Promise<T>): Promise<T> {
  try {
    const out = await run();
    if (s.state.problem) await s.note({ problem: null }).catch(() => undefined);
    return out;
  } catch (error) {
    if (error instanceof ElevenLabsError && error.problem === "bad_key") await s.note({ problem: "bad_key" }).catch(() => undefined);
    throw error;
  }
}

export default defineServer(manifest, {
  settings: {
    // Where the key was sealed before ElevenLabs was a source: its own settings row.
    legacy: { api_key: "settings\nelevenlabs" },
    options: {
      voice: async (s) =>
        (await noting(s, () => listVoices(key(s)))).map((v) => ({
          value: v.id,
          label: v.name,
          detail: v.traits || (v.mine ? "Your voice" : "ElevenLabs voice"),
          group: v.mine ? "Your voices" : "ElevenLabs voices",
          preview: v.preview_url,
        })),
    },
    async check(next, changed) {
      const k = key(next);
      const now = new Date().toISOString();
      let voices;
      try {
        // The key has to list voices (to pick one) and start a Talk session; both are free to check.
        voices = await listVoices(k);
        if (changed.has("api_key")) await singleUseToken(k, "realtime_scribe");
      } catch (error) {
        if (error instanceof ElevenLabsError && error.problem === "bad_key")
          throw new ElevenLabsError("bad_key", changed.has("api_key") ? "ElevenLabs didn't accept that key. Check you copied all of it, or make a new one." : undefined);
        throw error;
      }
      const asked = typeof next.values.voice === "string" ? voices.find((v) => v.id === next.values.voice) : undefined;
      if (changed.has("voice") && !asked) throw new AthenaInputError("That voice isn't in your ElevenLabs account any more", 404);
      const voice = asked ?? defaultVoice(voices);
      return {
        values: voice ? { voice: voice.id } : undefined,
        state: {
          labels: { voice: voice?.name ?? null },
          problem: null,
          checked_at: now,
          ...(changed.has("api_key") ? { connected_at: now } : {}),
        },
      };
    },
    async status(s) {
      try {
        return { usage: await noting(s, () => fetchUsage(key(s))) };
      } catch (error) {
        return { usage: null, usage_problem: error instanceof ElevenLabsError ? error.problem : "failed" };
      }
    },
  },
  capabilities: {
    "voice.speak": {
      sampleRate: SPEECH_SAMPLE_RATE,
      voice: (s) => (typeof s.values.voice === "string" ? s.values.voice : null),
      voiceShape: /^[A-Za-z0-9]{8,64}$/,
      speak: (s, voice, text, signal) => noting(s, () => speak(key(s), voice, text, signal)),
      warm: (s, voice, opts) => warmSpeech(key(s), voice, opts),
    },
    "voice.listen": {
      transcribe: (s, audio, mimeType) => noting(s, () => transcribeRecording(key(s), audio, mimeType)),
      live: (s) => noting(s, async () => ({ url: listenUrl(await singleUseToken(key(s), "realtime_scribe")), sampleRate: LISTEN_SAMPLE_RATE })),
    },
  },
});
