/**
 * The app's side of Talk (netlify/lib/voice/routes.ts): listening and speaking
 * through the sources picked in Settings → Services. What each source is set
 * up with is db/source-settings.ts.
 */

import { ApiError, getToken, isSampleMode } from "./api";
import { fetchServices } from "./source-settings";

export type VoiceProblem = "not_connected" | "bad_key" | "not_allowed" | "no_credits" | "busy" | "voice" | "unreachable" | "failed" | "setup" | "format";

/** An API failure that says what went wrong at the voice source. */
export class VoiceApiError extends ApiError {
  constructor(
    message: string,
    status: number,
    readonly reason: VoiceProblem | null,
  ) {
    super(message, status);
  }
}

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { ...init, headers });
  } catch (error) {
    if ((error as { name?: string })?.name === "AbortError") throw error;
    throw new VoiceApiError("Couldn't reach Athena. Check your connection.", 0, "unreachable");
  }
  if (res.ok) return res;
  let message = res.status === 429 ? "That's a lot of talking for one minute. Try again in a moment." : `${res.status} ${res.statusText}`;
  let reason: VoiceProblem | null = res.status === 429 ? "busy" : null;
  try {
    const body = (await res.json()) as { error?: string; reason?: VoiceProblem };
    if (body.error) message = body.error;
    if (body.reason) reason = body.reason;
  } catch {
    // not JSON (the platform's own rate-limit page)
  }
  throw new VoiceApiError(message, res.status, reason);
}

// ---------- the services ----------

/** Whether Talk can start: a source is set up to speak. Listening live is checked when Talk first listens. */
export async function talkReady(): Promise<boolean> {
  const speak = (await fetchServices()).find((s) => s.id === "voice.speak");
  return !!speak?.resolved.use;
}

// ---------- Talk ----------

/** Where to stream the microphone for one turn: a socket URL carrying a single-use token. */
export async function talkListenUrl(signal?: AbortSignal): Promise<{ url: string; sampleRate: number }> {
  const res = await call("/talk/listen", { method: "POST", signal });
  const { url, sample_rate } = (await res.json()) as { url: string; sample_rate: number };
  return { url, sampleRate: sample_rate };
}

/** A single-use ticket (30 seconds) that opens the Talk session socket; a WebSocket can't carry the bearer token. */
export async function talkTicket(): Promise<string> {
  const res = await call("/talk/ticket", { method: "POST" });
  return ((await res.json()) as { ticket: string }).ticket;
}

/** Athena's reply as speech: a stream of 16-bit PCM and its sample rate. `source` speaks with that source, not the one picked. */
export async function talkSpeak(text: string, opts: { voiceId?: string; source?: string; signal?: AbortSignal } = {}): Promise<{ body: ReadableStream<Uint8Array>; sampleRate: number }> {
  const res = await call("/talk/speak", { method: "POST", body: JSON.stringify({ text, voice_id: opts.voiceId, source: opts.source }), signal: opts.signal });
  if (!res.body) throw new VoiceApiError("This browser can't play streamed speech.", 0, "failed");
  return { body: res.body, sampleRate: Number(res.headers.get("X-Sample-Rate")) || 24_000 };
}

/** Whether Talk can run here at all: a microphone, Web Audio and WebSockets (or sample mode, which fakes them). */
export function talkSupported(): boolean {
  if (isSampleMode()) return true;
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext;
  return !!Ctx && !!navigator.mediaDevices?.getUserMedia && typeof WebSocket === "function" && window.isSecureContext;
}
