/**
 * Sources: one folder per service or file format (sources/<id>/), each with a manifest that says what it is, how
 * Athena reaches it and what kinds of data it gives. Pure data and types, shared by the server, the app and the docs
 * generators: nothing here does I/O.
 *
 * A manifest is a ConnectorPreset (lib/connector-presets.ts) plus what the preset didn't say:
 *  - connections: each way to reach the source, a sign-in and a route. A route is "direct" (Athena calls the
 *    service's own API through an adapter), "mcp" (the service's MCP server), "import" (a file) or "email".
 *  - capabilities: the kinds of data or action it provides, by id (CAPABILITY_IDS). A capability whose contract
 *    hasn't been written yet (lib/capabilities/) is only a tag: it says what the source gives, and nothing checks
 *    an implementation.
 *  - order: its place in the "Add an account" directory.
 *  - regions, hosts: where it's useful and which hosts it calls.
 *  - dues, notifications: what it can tell the owner (lib/proactive/).
 *
 * sources/index.ts lists every manifest; `npm run sources:index` writes it.
 */
import type { ConnectorAuthType, ConnectorPreset } from "../connector-presets";

/** Every kind of data or action a source can provide. */
export const CAPABILITY_IDS = [
  "mail",
  "mail.drafts",
  "calendar",
  "calendar.rsvp",
  "calendar.write",
  "contacts",
  "work",
  "documents",
  "tasks",
  "plays",
  "library",
  "health",
  "habits",
  "mood",
  "places",
  "trips",
  "purchases",
  "transit.route",
  "transit.lines",
  "transit.departures",
  "flights",
  "vehicle",
  "transactions",
  "energy",
  "appliances",
  "weather",
] as const;
export type CapabilityId = (typeof CAPABILITY_IDS)[number];

/** How a connection reaches its source. */
export type SourceRoute = "direct" | "mcp" | "import" | "email";

export interface SourceConnection {
  /** Stable within the source: "oauth", "key", "mcp", "file". */
  id: string;
  auth: ConnectorAuthType;
  via: SourceRoute;
  /**
   * Gmail and Google Calendar only: the connection used when an account's `oauth.google_route` is this value
   * (lib/connector-presets.ts googleDirect). Every other connection is chosen by `auth` alone.
   */
  oauthRoute?: "mcp";
  /** What this connection provides. An MCP connection usually provides nothing typed: Ask and collections read its tools. */
  provides: CapabilityId[];
}

/** A date the source keeps in Life admin (an MOT, a tax renewal), and how Due soon words it. */
export interface DueKind {
  /** What Athena calls it: "MOT", "Car tax". */
  label: string;
  /** Days before the date to speak: [30, 7, 0]. */
  remind: number[];
  /** Ask's first reply when the nudge opens it. "{label}" is the asset's own label ("Ford Focus"). */
  prompt?: string;
}

/** A notification the source declares: one switch in Settings → Notifications, under the source. */
export interface SourceNotification {
  /** Stable within the source, [a-z_]: "cheap_tonight". The rule id is `source:<storageKey>:<id>`. */
  id: string;
  name: string;
  /** One line under the switch: when it speaks. */
  meta: string;
  /** On until the owner turns it off. Defaults to true. */
  default?: boolean;
}

export interface SourceManifest extends ConnectorPreset {
  /** Its place in the "Add an account" directory: lower comes first. */
  order: number;
  connections: SourceConnection[];
  /** What it provides, by capability. `{}` for a capability with nothing more to say. */
  capabilities: Partial<Record<CapabilityId, Record<string, unknown>>>;
  /** Country codes it's useful in ("GB"), or "*" for anywhere. */
  regions: "*" | string[];
  /** Every host Athena calls for it. Empty for an MCP-only source (its server's host is the account's URL). */
  hosts: string[];
  /** Read history on connect (netlify/lib/connectors/backfill.ts); the adapter has a `backfill`. */
  loadsHistory?: boolean;
  /**
   * Panels on the account's page that only this source has (app/src/components/account-panels.ts SOURCE_PANELS):
   * "playlists", "watch-history". Panels for a capability come from `connections` and need no flag.
   */
  panels?: string[];
  /** Dates it keeps in Life admin, by kind ("inspection", "tax"). */
  dues?: Record<string, DueKind>;
  notifications?: SourceNotification[];
}

/**
 * Declare a source. `const` keeps the literal types of the object, so later checks (defineServer) can read which
 * capabilities its connections provide.
 */
export function defineSource<const M extends SourceManifest>(m: M): M {
  return m;
}

/**
 * The id storage uses for a source: its provider id with hyphens as underscores ("dvsa-mot" → "dvsa_mot").
 * sensitive_blobs takes ^[a-z_]{2,30}$ and day_entries ^[a-z][a-z0-9_]{1,29}$; a valid key fits both.
 */
export function storageKeyOf(id: string): string {
  return id.replace(/-/g, "_");
}
export const STORAGE_KEY = /^[a-z_]{2,30}$/;

/** The connection an account uses: by its sign-in, and for Google by its route. Undefined when none matches. */
export function connectionFor(
  m: Pick<SourceManifest, "connections">,
  account: { auth_type: string; oauth?: { google_route?: string } | null },
): SourceConnection | undefined {
  const route = account.oauth?.google_route;
  return (
    m.connections.find((c) => c.auth === account.auth_type && c.oauthRoute !== undefined && c.oauthRoute === route) ??
    m.connections.find((c) => c.auth === account.auth_type && c.oauthRoute === undefined)
  );
}
