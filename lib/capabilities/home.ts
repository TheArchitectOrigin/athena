/**
 * Which sources Athena reads itself, from the registry: no list of providers. A source is sealed when one of its
 * connections provides `transactions` or `energy`: Athena reads it with no model (netlify/lib/connectors/money-sync.ts),
 * seals what it reads (lib/money.ts) and never offers its tools to Claude. The Home collection reads those and the
 * sources that provide `appliances` (netlify/lib/home/home-run.ts).
 */
import { SOURCE_MANIFESTS } from "../../sources/index";
import type { CapabilityId } from "../sources/types";

/** What Athena reads and seals itself. */
export const SEALED_CAPABILITIES: readonly CapabilityId[] = ["transactions", "energy"];
/** What the Home collection reads. */
export const HOME_CAPABILITIES: readonly CapabilityId[] = [...SEALED_CAPABILITIES, "appliances"];

/** Does any of the provider's connections provide one of these capabilities? */
export function providesAny(provider: string, caps: readonly CapabilityId[]): boolean {
  const m = SOURCE_MANIFESTS.find((x) => x.id === provider);
  return !!m?.connections.some((c) => (c.provides as readonly CapabilityId[]).some((p) => caps.includes(p)));
}

/** Read by Athena itself and sealed; its tools are never offered to Claude. */
export const isSealedSync = (provider: string): boolean => providesAny(provider, SEALED_CAPABILITIES);
/** Read by the Home collection. */
export const isHomeProvider = (provider: string): boolean => providesAny(provider, HOME_CAPABILITIES);
