// Apple Maps links in a note (lib/sources/types.ts EmbedRule.read). Apple Maps has no player: the app shows Athena's
// own still of the spot (GET /api/link-map), and "Open map" opens the maps app the owner picked for this device in
// Settings (lib/embeds.ts mapAppUrl).
import { latLng, PAIR, words, type Player } from "../_shared/players";

export function appleMaps(u: URL, host: string): Player | null {
  if (host !== "maps.apple.com" && host !== "maps.apple") return null;
  const p = u.searchParams;
  const pair = (k: string) => {
    const m = PAIR.exec(p.get(k) ?? "");
    return m ? latLng(m[1], m[2]) : undefined;
  };
  const at = pair("ll") ?? pair("coordinate") ?? pair("sll") ?? pair("q") ?? pair("daddr") ?? latLng(p.get("latitude") ?? undefined, p.get("longitude") ?? undefined);
  const name = words(p.get("q") && !PAIR.test(p.get("q")!) ? p.get("q")! : (p.get("name") ?? p.get("address") ?? undefined));
  if (!at && !name) return null;
  return { kind: "map", embedUrl: null, aspect: 4 / 3, ...(name ? { title: name } : {}), openUrl: u.toString(), ...(at ? { at } : {}), allow: "" };
}
