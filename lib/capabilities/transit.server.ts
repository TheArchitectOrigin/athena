/**
 * The transit capabilities' server half: from here on every source whose connections provide transit.route,
 * transit.lines or transit.departures must hand defineServer that implementation (lib/capabilities/transit.ts), and a
 * source that doesn't provide one can't. Types only; the drivers are netlify/lib/proactive/directions.ts (routes) and
 * netlify/lib/live-travel.ts (lines and departure boards).
 */
import type { DeparturesImplementation, LinesImplementation, RouteImplementation } from "./transit";

declare module "../../netlify/lib/sources" {
  interface CapabilityImplementations {
    "transit.route": RouteImplementation;
    "transit.lines": LinesImplementation;
    "transit.departures": DeparturesImplementation;
  }
}

export type { DeparturesImplementation, LinesImplementation, RouteImplementation };
