/**
 * The voice services' server half: from here on every source whose connections provide "voice.speak" or
 * "voice.listen" must hand defineServer an implementation, and a source that doesn't provide one can't. Each call
 * gets the source's own settings, opened (netlify/lib/source-settings.ts). The drivers are netlify/lib/voice/routes.ts
 * (dictation, Talk's listening and one-off speech) and netlify/server/talk/session.ts (a Talk session).
 *
 * Failures are VoiceErrors (./voice.ts) so the app can say what went wrong whichever source it was.
 */
import type { OpenSettings } from "../../netlify/lib/source-settings";

/** A connection opened ahead of the words and kept across a Talk session's lines, so the handshake isn't part of the wait. */
export interface WarmSpeech {
  /** True while it can take a line: open or opening, not failed or closed, and not in the middle of one. */
  readonly usable: boolean;
  /** How the last line on a reused connection ended: the service's end-of-turn message, or a pause in the audio. */
  readonly endedBy: "turn" | "gap" | null;
  /** Speak one line on it. Resolves like speak(). */
  say(text: string, signal?: AbortSignal): Promise<ReadableStream<Uint8Array>>;
  /** Keep an idle connection open. Spends nothing. */
  keepAlive(): void;
  /** Hang up (unused, or mid-speech). */
  close(): void;
}

export interface SpeakImplementation {
  /** Speech comes back as 16-bit little-endian mono PCM at this rate. */
  sampleRate: number;
  /** The voice it speaks in from its settings; null until one is picked. */
  voice(s: OpenSettings): string | null;
  /** How a voice id looks, for one the app asks for by name (a sample in the voice picker). */
  voiceShape: RegExp;
  /** One line: resolves once the first audio has arrived, with the rest still streaming in. */
  speak(s: OpenSettings, voice: string, text: string, signal?: AbortSignal): Promise<ReadableStream<Uint8Array>>;
  /** A connection kept across a Talk session; without one, each line is spoken on its own. */
  warm?(s: OpenSettings, voice: string, opts: { reuse?: boolean }): WarmSpeech;
}

export interface ListenImplementation {
  /** One recording to text; "" when there was no speech. */
  transcribe(s: OpenSettings, audio: ArrayBuffer, mimeType: string): Promise<string>;
  /** Where the app streams the microphone in Talk (a socket with a single-use token), when it listens live. */
  live?(s: OpenSettings): Promise<{ url: string; sampleRate: number }>;
}

declare module "../../netlify/lib/sources" {
  interface CapabilityImplementations {
    "voice.speak": SpeakImplementation;
    "voice.listen": ListenImplementation;
  }
}
