/**
 * Voice: two services, speaking (Athena's replies out loud in Talk) and listening (Talk, dictation and spoken
 * questions). Any source can provide either: its connection lists "voice.speak" or "voice.listen", its manifest says
 * what it can do below, and its server half implements it (./voice.server.ts). The owner picks which source does
 * each, with an optional backup, in Settings → Services (lib/source-settings.ts).
 *
 * Pure: shared by the app, the server and the manifests.
 */

/** What a speaking source says about itself in its manifest. */
export interface VoiceSpeakMeta {
  /** The model's plain name, shown on Services: "Eleven v4 Turbo". */
  model: string;
}

/** What a listening source says about itself in its manifest. */
export interface VoiceListenMeta {
  model: string;
  /** It can listen as the owner speaks, which Talk needs. Without it, it only writes down recordings (dictation). */
  live?: true;
  /** Athena listens with it until the owner picks another: the built-in one. */
  default?: true;
}

/** What went wrong, in terms the app can explain. "not_connected": no source is set up for this. */
export type VoiceProblem = "not_connected" | "bad_key" | "not_allowed" | "no_credits" | "busy" | "voice" | "unreachable" | "failed";

/** A failure with the status and wording the API should answer with (never 401: the app reads that as its own sign-in). */
export class VoiceError extends Error {
  constructor(
    message: string,
    public status: number,
    readonly problem: VoiceProblem = "failed",
  ) {
    super(message);
    this.name = "VoiceError";
  }
}

/**
 * Netlify buffers function request bodies up to 6MB, and binary bodies are base64-encoded on the way in (about 4.5MB
 * of audio). The app records at ~32kbps and stops at 3 minutes (~0.75MB), so this leaves room for browsers that
 * ignore the requested bitrate.
 */
export const MAX_AUDIO_BYTES = 4 * 1024 * 1024;
/** Below this there's no speech worth a model call (a second of Opus is ~4KB). */
export const MIN_AUDIO_BYTES = 1024;

/** What MediaRecorder produces (and a few file types), by the base type a listening source is given. */
const AUDIO_TYPES: Record<string, string> = {
  "audio/webm": "audio/webm",
  "audio/ogg": "audio/ogg",
  "audio/mp4": "audio/mp4",
  "audio/x-m4a": "audio/mp4",
  "audio/m4a": "audio/mp4",
  "audio/aac": "audio/aac",
  "audio/mpeg": "audio/mp3",
  "audio/mp3": "audio/mp3",
  "audio/wav": "audio/wav",
  "audio/x-wav": "audio/wav",
  "audio/flac": "audio/flac",
};

/** The audio type for a request's Content-Type ("audio/webm;codecs=opus" → "audio/webm"), or null. */
export function audioMimeType(contentType: string | null): string | null {
  const base = (contentType ?? "").split(";")[0].trim().toLowerCase();
  return AUDIO_TYPES[base] ?? null;
}
