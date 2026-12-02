/**
 * Where the owner is, for this device: the locale, units and region pack
 * every view formats with (lib/region.ts). Set before the first paint from
 * the copy kept here, then from the server's settings (or, in sample mode,
 * the sample profile), and again when the owner changes their Region answer.
 */

import { readRegion, REGION_KEY, setOwnerRegion, type Region } from "../../../lib/region";
import { fetchSettings, isSampleMode } from "../db/api";

const KEY = "athena.region";

function remember(r: Region | null): void {
  setOwnerRegion(r);
  try {
    if (r) localStorage.setItem(KEY, JSON.stringify(r));
    else localStorage.removeItem(KEY);
  } catch {
    // Storage unavailable: the next load asks again.
  }
}

/** The copy from last time, so the first paint is already in the owner's formats. Sync. */
export function bootRegion(): void {
  try {
    const raw = localStorage.getItem(KEY);
    const r = raw ? (JSON.parse(raw) as Region) : null;
    setOwnerRegion(r && typeof r.country === "string" ? r : null);
  } catch {
    setOwnerRegion(null);
  }
}

/** The owner's Region answer as it stands: the sample profile's, or the server's. Never throws. */
export async function syncRegion(): Promise<void> {
  try {
    if (isSampleMode()) {
      const { sampleOwnerFacts } = await import("../db/memory");
      const facts = await sampleOwnerFacts();
      // The current answer, not one it replaced.
      const value = (key: string) => facts.find((f) => !f.superseded_at && f.key.trim().toLowerCase() === key.toLowerCase())?.value ?? "";
      const r = readRegion(value(REGION_KEY), value("Home town"));
      remember(r.country ? r : null);
      return;
    }
    const { region } = await fetchSettings();
    if (region !== undefined) remember(region);
  } catch {
    // Offline or signed out: keep what's set.
  }
}
