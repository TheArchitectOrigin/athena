/**
 * Google's Routes API (computeRoutes), as Leave by asks it (transit.route): public transport arriving by the start,
 * then on foot when transit has no route; on foot or by bike when that's the way; a drive in the traffic now. Each
 * request is billed to the owner's project, so the driver asks once per event and keeps the answer
 * (netlify/lib/proactive/directions.ts). Covers anywhere Google has routes.
 *
 * What leaves Athena: two coordinates and the arrival time (a drive: leaving now). And the key, in a header.
 */
import type { AskJson, Route, RouteImplementation, Spot } from "../../lib/capabilities/transit";
import type { TravelMode } from "../../lib/proactive/types";

export const GOOGLE_ROUTES_URL = "https://routes.googleapis.com/directions/v2:computeRoutes";
/** Two points beside Trafalgar Square: a key check, not anyone's journey. */
export const CHECK_FROM = { latitude: 51.508, longitude: -0.128 };
export const CHECK_TO = { latitude: 51.5074, longitude: -0.127 };

const SOURCE = "google_routes";
const fixed = (n: number) => n.toFixed(5);

/** A computeRoutes answer ("duration": "1534s") → minutes. */
export function readGoogle(raw: unknown, mode: TravelMode): Route | null {
  const d = (raw as { routes?: Array<{ duration?: string }> })?.routes?.[0]?.duration;
  const s = typeof d === "string" ? Number(d.replace(/s$/, "")) : NaN;
  return Number.isFinite(s) && s > 0 ? { minutes: Math.max(1, Math.round(s / 60)), mode, source: SOURCE } : null;
}

type GoogleMode = "TRANSIT" | "WALK" | "BICYCLE" | "DRIVE";

/** The body computeRoutes is sent for each way of travelling. A drive is traffic-aware, leaving now (Google takes no arrival time for one). */
export function googleBody(from: Spot, to: Spot, arriveBy: Date, mode: GoogleMode): Record<string, unknown> {
  const point = (p: Spot) => ({ location: { latLng: { latitude: Number(fixed(p.lat)), longitude: Number(fixed(p.lng)) } } });
  return {
    origin: point(from),
    destination: point(to),
    travelMode: mode,
    ...(mode === "TRANSIT" ? { arrivalTime: arriveBy.toISOString() } : {}),
    ...(mode === "DRIVE" ? { routingPreference: "TRAFFIC_AWARE" } : {}),
  };
}

export const googleRoute: RouteImplementation = {
  covers: () => true,
  async route(q, key, ask: AskJson) {
    const call = (mode: GoogleMode) =>
      ask(GOOGLE_ROUTES_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key ?? "", "X-Goog-FieldMask": "routes.duration" },
        body: JSON.stringify(googleBody(q.from, q.to, q.arriveBy, mode)),
      });
    if (q.mode === "drive") return readGoogle(await call("DRIVE"), "drive");
    if (q.mode === "cycle") return readGoogle(await call("BICYCLE"), "cycle");
    if (q.mode === "walk") return readGoogle(await call("WALK"), "walk");
    return readGoogle(await call("TRANSIT"), "transit") ?? readGoogle(await call("WALK"), "walk");
  },
};

/** One walking route between two fixed points, asking only for its duration. */
export function googleCheck(key: string): { url: string; init: RequestInit } {
  return {
    url: GOOGLE_ROUTES_URL,
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": "routes.duration" },
      body: JSON.stringify({ origin: { location: { latLng: CHECK_FROM } }, destination: { location: { latLng: CHECK_TO } }, travelMode: "WALK" }),
    },
  };
}
