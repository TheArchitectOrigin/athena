/**
 * Talk and dictation, through whichever sources the owner picked for listening and speaking in Settings → Services
 * (netlify/lib/source-settings.ts useService). Mounted by netlify/functions/api.ts behind the same bearer token as
 * the rest of /api/*.
 *
 *   POST /api/talk/listen   → { url, sample_rate } a socket to stream the microphone to, from a source that listens live
 *   POST /api/talk/speak    { text, voice_id?, source? } → streamed 16-bit PCM (X-Sample-Rate)
 *
 * A Talk session speaks over one WebSocket instead (POST /api/talk/ticket, then GET /api/talk/session;
 * netlify/server/talk/session.ts); /api/talk/speak is what the app falls back to when that socket isn't open, and
 * what a source's page uses to play a voice (`source` names it).
 *
 * /api/talk/* enters through the Netlify Server (netlify/server/routes/talk.ts), which rate-limits it in code: every
 * call can spend the owner's credits with the source.
 *
 * transcribeDictation() is /api/voice/transcribe's: the listening source, then its backup if it fails.
 */
import { AthenaInputError } from "../../../lib/db";
import { VoiceError } from "../../../lib/capabilities/voice";
import { useService } from "../source-settings";

type Json = (data: unknown, status?: number) => Response;

/** A reply is one or two sentences; this is generous and stops a pasted essay. */
export const MAX_TEXT = 2000;
const SOURCE_ID = /^[a-z0-9-]{2,40}$/;

async function body(req: Request): Promise<Record<string, unknown>> {
  try {
    const b = await req.json();
    if (b && typeof b === "object") return b as Record<string, unknown>;
  } catch {
    // fall through
  }
  throw new AthenaInputError("Invalid JSON body");
}

function failure(json: Json, error: unknown): Response {
  if (error instanceof VoiceError) return json({ error: error.message, reason: error.problem }, error.status);
  throw error;
}

export const NOT_CONNECTED = { error: "Set up a voice for Talk in Settings → Services first.", reason: "not_connected" } as const;
const NO_LIVE = { error: "Talk needs a source that listens as you speak. Pick one for Listening in Settings → Services.", reason: "not_connected" } as const;

// ---------- /api/talk ----------

export async function handleTalkRoutes(req: Request, segments: string[], json: Json, headers: Record<string, string>): Promise<Response | null> {
  const [, , action] = segments;
  if (segments.length !== 3 || (action !== "listen" && action !== "speak")) return null;
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  if (action === "listen") {
    const [first] = await useService("voice.listen", { need: (_, impl) => !!impl.live });
    if (!first) return json(NO_LIVE, 503);
    try {
      const { url, sampleRate } = await first.impl.live!(first.settings);
      return json({ url, sample_rate: sampleRate });
    } catch (error) {
      return failure(json, error);
    }
  }

  const b = await body(req);
  const text = typeof b.text === "string" ? b.text.trim().slice(0, MAX_TEXT) : "";
  if (!text) throw new AthenaInputError("Missing 'text'");
  const only = typeof b.source === "string" && SOURCE_ID.test(b.source) ? b.source : undefined;
  const [first] = await useService("voice.speak", { only });
  if (!first) return json(NOT_CONNECTED, 503);
  const { impl, settings } = first;
  const override = typeof b.voice_id === "string" && impl.voiceShape.test(b.voice_id) ? b.voice_id : null;
  const voice = override ?? impl.voice(settings);
  if (!voice) return json({ error: `Pick a voice for Athena on ${first.manifest.label}'s page in Settings → Services first.`, reason: "voice" }, 422);
  try {
    const stream = await impl.speak(settings, voice, text, req.signal);
    return new Response(stream, {
      status: 200,
      headers: { ...headers, "Content-Type": "audio/pcm", "X-Sample-Rate": String(impl.sampleRate), "Cache-Control": "no-store" },
    });
  } catch (error) {
    return failure(json, error);
  }
}

// ---------- dictation ----------

/** One recording to text: the listening source the owner picked, then its backup if that one can't right now. */
export async function transcribeDictation(audio: ArrayBuffer, mimeType: string): Promise<string> {
  const sources = await useService("voice.listen");
  if (!sources.length) throw new VoiceError("Voice isn't available on this site. Set up a source for Listening in Settings → Services.", 503, "not_connected");
  for (const [i, { manifest, impl, settings }] of sources.entries()) {
    try {
      return await impl.transcribe(settings, audio, mimeType);
    } catch (error) {
      if (!(error instanceof VoiceError)) throw error;
      const next = sources[i + 1];
      // With no backup, the audio stays with this source: its own words say what went wrong.
      if (!next) throw error;
      console.warn(`Athena voice: ${manifest.label} couldn't transcribe (${error.problem}); using ${next.manifest.label} instead`);
    }
  }
  throw new VoiceError("Couldn't transcribe that recording", 502);
}
