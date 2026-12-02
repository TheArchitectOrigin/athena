/**
 * /api/talk/* — Talk's listening tokens and spoken replies. 30 requests a
 * minute per credential (../shared.ts countRequest): every call can spend
 * the owner's credits with the speaking or listening source. A session socket counts against the
 * credential its ticket was issued to.
 *
 *   POST /api/talk/ticket    (bearer) → { ticket, expires_in } for the socket below
 *   GET  /api/talk/session   ?ticket=… upgraded to a WebSocket: one Talk session (../talk/session.ts)
 *   POST /api/talk/listen, /api/talk/speak: netlify/lib/voice/routes.ts through the
 *        REST dispatcher in netlify/functions/api.ts (same bearer auth). The app
 *        falls back to /speak when the socket isn't open.
 */
import { onShutdown, upgradeWebSocket, type Context } from "@netlify/server";
import api from "#netlify/functions/api";
import { NOT_CONNECTED } from "#netlify/lib/voice/routes";
import { useService } from "#netlify/lib/source-settings";
import { ANON_LIMIT, countRequest, isFull, jsonResponse, limitKey, rateLimit } from "../shared";
import { attachTalkSession, closeTalkSessions, type TalkSocket } from "../talk/session";
import { issueTicket, ticketHolder, TICKET_TTL_MS } from "../talk/ticket";

const LIMIT = 30;

// An instance that's stopping (a deploy, 8 hours up) would otherwise hold these for up to 90 s.
onShutdown(() => closeTalkSessions());

const isUpgrade = (req: Request) => req.method === "GET" && req.headers.get("upgrade")?.toLowerCase() === "websocket";

export async function handleTalk(req: Request, context: Context): Promise<Response> {
  const url = new URL(req.url);

  if (url.pathname === "/api/talk/session" && isUpgrade(req)) {
    // The ticket is the proof of sign-in: only an authenticated POST can have been given one.
    const holder = ticketHolder(url.searchParams.get("ticket"), context.ip);
    const key = limitKey("talk", holder ? { id: holder } : null, context.ip);
    const limited = rateLimit(key, holder ? LIMIT : ANON_LIMIT);
    if (limited) return limited;
    if (!holder) return jsonResponse({ error: "Unauthorized" }, 401);
    // The source picked for speaking in Settings → Services, with its settings opened here; nothing of it reaches the app.
    const [speaker] = await useService("voice.speak");
    if (!speaker) return jsonResponse(NOT_CONNECTED, 503);
    const { impl, settings } = speaker;
    // A ping every 30 s; a client that doesn't answer one is closed.
    const { socket, response } = upgradeWebSocket(req, { idleTimeout: 30 });
    attachTalkSession(socket as unknown as TalkSocket, {
      voiceId: impl.voice(settings),
      voiceShape: impl.voiceShape,
      sampleRate: impl.sampleRate,
      open: impl.warm ? (voiceId, opts) => impl.warm!(settings, voiceId, opts) : undefined,
      speakOnce: (voiceId, text, signal) => impl.speak(settings, voiceId, text, signal),
      // Each spoken reply counts against the same limit a POST /api/talk/speak would.
      allow: () => rateLimit(key, LIMIT) === null,
      refused: () => settings.note({ problem: "bad_key" }),
    });
    return response;
  }

  const { who, limited } = await countRequest(req, "talk", LIMIT, context.ip);
  if (limited) return limited;

  if (url.pathname === "/api/talk/ticket") {
    if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);
    if (!who || !isFull(who)) return jsonResponse({ error: "Unauthorized" }, 401);
    return jsonResponse({ ticket: issueTicket(context.ip, Date.now(), who.id), expires_in: TICKET_TTL_MS / 1000 }, 200, { "Cache-Control": "no-store" });
  }

  if (url.pathname === "/api/talk/session") return jsonResponse({ error: "Connect with a WebSocket" }, 426, { Upgrade: "websocket" });

  return api(req, context as never);
}
