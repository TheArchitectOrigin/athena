/**
 * Where what Athena last saw of the home's appliances lives: one `settings`
 * row, key 'appliances', whose value is { sealed: <the whole ApplianceStore,
 * sealed with the data key> }. What an appliance is doing, and when it last
 * ran, shows when someone's home, so none of it is readable in the database
 * (docs: security/encryption). No migration: `settings` already takes any key.
 *
 * Written by netlify/lib/home/appliance-sync.ts every 15 minutes; read by
 * the House page.
 */
import { dataKeyConfigured, DataKeyMissing, openStrict, sealText } from "./data-box";
import { qRaw } from "./db";
import type { ApplianceState, ApplianceStore } from "./home-appliances";

export const APPLIANCES_KEY = "appliances";

export async function loadAppliances(): Promise<ApplianceStore> {
  const [row] = await qRaw<{ value: { sealed?: string } }>(`SELECT value FROM settings WHERE key = $1`, [APPLIANCES_KEY]);
  if (!row?.value?.sealed) return { accounts: {} };
  const o = JSON.parse(openStrict(row.value.sealed)) as Partial<ApplianceStore>;
  const accounts = o.accounts && typeof o.accounts === "object" ? o.accounts : {};
  for (const account of Object.values(accounts)) account.appliances = (account.appliances ?? []).map(neutral);
  return { accounts };
}

/**
 * Stores sealed before the appliances contract kept Home Connect's own words ("Run"); the next look replaces them,
 * and until then they read in the contract's (lib/capabilities/appliances.ts).
 */
const OLD_WORDS: Record<string, Pick<ApplianceState, "state" | "detail">> = {
  Inactive: { state: "off" },
  Ready: { state: "idle" },
  DelayedStart: { state: "idle", detail: "delayed" },
  Run: { state: "running" },
  Pause: { state: "paused" },
  ActionRequired: { state: "needs_action" },
  Finished: { state: "finished" },
  Error: { state: "idle", detail: "fault" },
  Aborting: { state: "idle", detail: "stopping" },
};
function neutral(a: ApplianceState): ApplianceState {
  const old = typeof a.state === "string" ? OLD_WORDS[a.state as string] : undefined;
  return old ? { ...a, ...old } : a;
}

export async function saveAppliances(store: ApplianceStore): Promise<void> {
  if (!dataKeyConfigured()) throw new DataKeyMissing();
  await qRaw(`INSERT INTO settings (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [
    APPLIANCES_KEY,
    JSON.stringify({ sealed: sealText(JSON.stringify(store)) }),
  ]);
}
