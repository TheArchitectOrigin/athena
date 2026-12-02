/**
 * What moving presets and adapters into sources/ must not change: the directory (every preset, in order), which
 * adapter takes each account shape, the tools each adapter offers, directApi() and HISTORY_LOADS. Serialised to
 * sources-golden.json by `npm run sources:golden`; sources-golden.test.ts compares. Recorded on main before the
 * first move; regenerate only for a change that's meant to show here.
 */
import { CONNECTOR_PRESETS, HISTORY_LOADS, directApi } from "../../lib/connector-presets";
import { directFor } from "./connectors/direct";
import { backfillFor } from "./connectors/backfill";
import { recentFor } from "./connectors/media-sync";

const plain = (v: unknown): unknown => JSON.parse(JSON.stringify(v));
/** What a manifest adds to a preset: not part of what the directory showed before. */
const MANIFEST_ONLY = ["order", "connections", "capabilities", "regions", "hosts", "loadsHistory", "newSince", "itemId", "resultLinks", "linkPreview", "lifeLog", "keyEnv", "sealed", "dues", "notifications", "ask", "glance", "activity", "importer", "account", "entryName", "panels", "app", "embeds", "directions", "privateHosts", "calls"];
const presetFields = (p: object) => Object.fromEntries(Object.entries(plain(p) as Record<string, unknown>).filter(([k]) => !MANIFEST_ONLY.includes(k)));

export function golden() {
  const presets = CONNECTOR_PRESETS.map(presetFields);
  const routes: Array<Record<string, unknown>> = [];
  for (const p of CONNECTOR_PRESETS) {
    const auths = [p.auth, ...(p.altAuth ?? [])];
    for (const auth_type of auths)
      for (const google_route of [undefined, "mcp" as const]) {
        const c = { provider: p.id, auth_type, oauth: google_route ? { google_route } : {}, scope: p.scope };
        const a = directFor(c);
        routes.push({
          provider: p.id,
          auth_type,
          google_route: google_route ?? null,
          adapter: a?.id ?? null,
          directApi: directApi(c),
          tools: a ? a.tools(c).map((t) => t.name) : null,
          // Read through the source's capability where it has one (lib/capabilities/plays.server.ts), else the adapter.
          backfill: backfillFor(c) ? [...backfillFor(c)!.tools].sort() : null,
          recent: recentFor(c)?.source ?? null,
        });
      }
  }
  return { presets, routes, historyLoads: [...HISTORY_LOADS].sort() };
}

if (process.argv[1]?.endsWith("sources-golden.ts")) {
  const { writeFileSync } = await import("node:fs");
  writeFileSync(new URL("./sources-golden.json", import.meta.url), JSON.stringify(golden(), null, 1) + "\n");
}
