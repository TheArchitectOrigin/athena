/**
 * The appliances capability: what each of the home's appliances is doing, as one snapshot per look. Pure: the app,
 * the server and the contract kit (appliances.test-kit.ts) all read it. What Athena makes of the looks (finished
 * programmes on Days, House's lines) is in lib/home-appliances.ts.
 *
 * Sources. An appliance hub is a source whose manifest lists `appliances` under capabilities and whose server module
 * implements AppliancesImplementation: read() every appliance on the account, with its state in the neutral words
 * below. The 15-minute look (netlify/lib/home/appliance-sync.ts) reads every account whose source provides it.
 *
 * States. Each source maps its own words onto one list, so House and Days never read a vendor's: Home Connect's
 * "Run" is running, its "Inactive" off. `detail` keeps what the list folds together, for the line House shows.
 */
import type { Connector, ConnectorSecrets } from "../connectors";

/** What an appliance is doing. */
export const APPLIANCE_STATES = ["idle", "running", "paused", "finished", "needs_action", "off"] as const;
export type ApplianceStatus = (typeof APPLIANCE_STATES)[number];

/** What a state folds together: a start that's set for later, a fault, a programme being stopped. */
export const APPLIANCE_DETAILS = ["delayed", "fault", "stopping"] as const;
export type ApplianceDetail = (typeof APPLIANCE_DETAILS)[number];

/**
 * The kinds of appliance Athena words ("Washer" → "Washing machine"), as the contract spells them. A source maps
 * its own kinds onto these where it can; any other word is shown spaced out.
 */
export const APPLIANCE_TYPES = [
  "AirConditioner",
  "CleaningRobot",
  "CoffeeMaker",
  "CookProcessor",
  "Dishwasher",
  "Dryer",
  "Freezer",
  "FridgeFreezer",
  "Hob",
  "Hood",
  "Microwave",
  "Oven",
  "Refrigerator",
  "WarmingDrawer",
  "Washer",
  "WasherDryer",
  "WineCooler",
] as const;

/** One appliance at one look. */
export interface ApplianceSnapshot {
  /** The source's own id for it: opaque, stable. */
  id: string;
  /** What the owner named it in the vendor's app; "" when they didn't. */
  name: string;
  /** One of APPLIANCE_TYPES where it fits; otherwise the source's own word. */
  type: string;
  brand: string;
  connected: boolean;
  /** Absent when offline or not said. */
  state?: ApplianceStatus;
  detail?: ApplianceDetail;
  door?: "Open" | "Closed" | "Locked";
  /** The programme under way: the source's own key, and its name when the source gives one. */
  program?: { key: string; name?: string };
  remaining_s?: number;
  elapsed_s?: number;
  /** 0 to 100. */
  progress?: number;
}

/** In the middle of a programme. A delayed start hasn't begun. */
export const isRunning = (state: ApplianceStatus | undefined): boolean => state === "running" || state === "paused" || state === "needs_action";

/** What's wrong with one snapshot, or null. */
export function applianceSnapshotProblem(raw: unknown): string | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return "a snapshot is an object";
  const a = raw as Record<string, unknown>;
  const known = ["id", "name", "type", "brand", "connected", "state", "detail", "door", "program", "remaining_s", "elapsed_s", "progress"];
  for (const k of Object.keys(a)) if (!known.includes(k)) return `unknown field ${k}`;
  if (typeof a.id !== "string" || !a.id) return "id: the source's own id";
  for (const k of ["name", "type", "brand"]) if (typeof a[k] !== "string") return `${a.id}: ${k} is text`;
  if (typeof a.connected !== "boolean") return `${a.id}: connected is true or false`;
  if (a.state !== undefined && !(APPLIANCE_STATES as readonly unknown[]).includes(a.state)) return `${a.id}: state is one of ${APPLIANCE_STATES.join(", ")}, not the source's own word (${String(a.state)})`;
  if (a.detail !== undefined && !(APPLIANCE_DETAILS as readonly unknown[]).includes(a.detail)) return `${a.id}: detail is one of ${APPLIANCE_DETAILS.join(", ")}`;
  if (!a.connected && a.state !== undefined) return `${a.id}: an appliance that's offline has no state`;
  if (a.door !== undefined && !["Open", "Closed", "Locked"].includes(a.door as string)) return `${a.id}: door is Open, Closed or Locked`;
  if (a.program !== undefined && (typeof a.program !== "object" || typeof (a.program as { key?: unknown }).key !== "string")) return `${a.id}: program has a key`;
  for (const k of ["remaining_s", "elapsed_s"]) if (a[k] !== undefined && !(typeof a[k] === "number" && Number.isInteger(a[k]) && (a[k] as number) >= 0)) return `${a.id}: ${k} is whole seconds`;
  if (a.progress !== undefined && !(typeof a.progress === "number" && a.progress >= 0 && a.progress <= 100)) return `${a.id}: progress is 0 to 100`;
  return null;
}

/** What a source's manifest says under capabilities.appliances: nothing yet. */
export type AppliancesCapability = Record<string, never>;

export function appliancesCapabilityProblems(raw: unknown): string[] {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return ["capabilities.appliances: {}"];
  return Object.keys(raw).map((k) => `capabilities.appliances: unknown field ${k}`);
}

// ---------- What a source implements (sources/<id>/server.ts) ----------

export interface AppliancesImplementation {
  /**
   * Every appliance on the account at this look, in the neutral words. An appliance that can't be read just now comes
   * back without a state. A refused read throws (LifeApiError: 429 to slow down, `owner` to sign in again).
   */
  read(connector: Pick<Connector, "id" | "url" | "provider">, secrets: ConnectorSecrets): Promise<ApplianceSnapshot[]>;
}
