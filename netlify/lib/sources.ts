/**
 * The server side of a source (sources/<id>/server.ts): the adapter that signs in to it and reads it, and the
 * capabilities it implements. Server only.
 *
 * A capability's contract lives in lib/capabilities/<name>.ts. Its server half adds the implementation's shape to
 * CapabilityImplementations below, by declaration merging from its own file:
 *
 *   declare module "../../netlify/lib/sources" {
 *     interface CapabilityImplementations { energy: EnergySource }
 *   }
 *
 * From then on defineServer requires an implementation of that capability from every source whose connections
 * provide it, and refuses one from a source that doesn't. A capability with no entry here is a tag: nothing is
 * required. Sources reached only through MCP, a file or email have no server module unless they implement one.
 */
import type { CapabilityId, SourceManifest } from "../../lib/sources/types";
import type { DirectAdapter } from "./connectors/direct";
import type { ImportServer } from "./days/importer";
import type { Connector, ConnectorSecrets } from "../../lib/connectors";
// Each landed contract's server half, so every program that reads CapabilityImplementations sees it.
import type {} from "../../lib/capabilities/plays.server";
import type {} from "../../lib/capabilities/transactions.server";
import type {} from "../../lib/capabilities/energy.server";
import type {} from "../../lib/capabilities/appliances.server";
import type {} from "../../lib/capabilities/chat.server";
import type {} from "../../lib/capabilities/voice.server";
import type {} from "../../lib/capabilities/maps.server";
import type {} from "../../lib/capabilities/geocode.server";
import type {} from "../../lib/capabilities/fx.server";
import type {} from "../../lib/capabilities/search.server";
import type {} from "../../lib/capabilities/ai.server";
import type { SettingOption, SettingsServer } from "./source-settings";

/** Each capability's implementation, keyed by capability id. Empty here; each capability's server file adds its own. */
export interface CapabilityImplementations {}

/** The capabilities any of a manifest's connections provide. */
type Provided<M> = M extends { connections: ReadonlyArray<{ provides: ReadonlyArray<infer C> }> } ? C : never;
/** Of those, the ones whose contract has landed (and so must be implemented). */
type RequiredCaps<M> = Extract<Provided<M>, keyof CapabilityImplementations>;

export interface SourceServer {
  /** The manifest's id. */
  id: string;
  /** The adapter for the source's direct connections. Several sources may share one (Google's serves Gmail and Calendar). */
  adapter?: DirectAdapter;
  /** The capabilities it implements, by id. */
  capabilities?: Partial<{ [K in keyof CapabilityImplementations]: CapabilityImplementations[K] }>;
  /** Its file import (lib/capabilities/importer.ts), reached at /api/import/<id> (netlify/lib/days/import-route.ts). */
  importer?: ImportServer;
  /** Artists' genres from its own catalogue, for Music's genre radar (netlify/lib/music-genres.ts). */
  genres?: GenreLookup;
  /** What it does with the settings the owner sets on its page (the manifest's `settings`): ./source-settings.ts. */
  settings?: SettingsServer;
  /** For a source with nothing to set up: whether this deploy can reach it (AI Gateway is on). Missing: always. */
  available?: () => boolean;
}

/**
 * Opened once a run with a connected account's sign-in; then an artist's genres by name, strongest first. Null when
 * it has no such artist, [] when it has the artist and no genres. Throws when it can't be reached or refuses.
 */
export interface GenreLookup {
  open(connector: Connector, secrets: ConnectorSecrets): (name: string) => Promise<string[] | null>;
}

type ServerInput<M> = {
  adapter?: DirectAdapter;
  importer?: ImportServer;
  genres?: GenreLookup;
  settings?: SettingsServer;
  available?: () => boolean;
} & ([RequiredCaps<M>] extends [never]
  ? { capabilities?: { [id: string]: never } }
  : { capabilities: { [K in RequiredCaps<M>]: CapabilityImplementations[K] } });

export function defineServer<const M extends Pick<SourceManifest, "id" | "connections">>(manifest: M, server: ServerInput<M>): SourceServer {
  return { id: manifest.id, ...(server as Omit<SourceServer, "id">) };
}

/** A source's implementation of one capability, or undefined when it has none. */
export function capabilityOf<K extends keyof CapabilityImplementations>(server: SourceServer | undefined, id: K): CapabilityImplementations[K] | undefined {
  return server?.capabilities?.[id] as CapabilityImplementations[K] | undefined;
}

/** Re-exported for capability files that only need the id type. */
export type { CapabilityId, SettingOption };
