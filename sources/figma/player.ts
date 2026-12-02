// Figma's player for its links in a note (lib/sources/types.ts EmbedRule.read): a design, prototype, board or deck on
// embed.figma.com, with its node when the address picks one.
import { decodeSafe, words, type Player } from "../_shared/players";

const FIGMA_TYPES: Record<string, string> = { file: "design", design: "design", proto: "proto", board: "board", slides: "slides", deck: "slides" };

export function figma(u: URL, host: string): Player | null {
  if (host !== "figma.com" && host !== "www.figma.com" && host !== "embed.figma.com") return null;
  const [type, key, slug] = u.pathname.split("/").filter(Boolean);
  const kind = FIGMA_TYPES[type];
  if (!kind || !key || !/^[A-Za-z0-9]{10,64}$/.test(key)) return null;
  const params = new URLSearchParams();
  const node = u.searchParams.get("node-id");
  if (node && /^[0-9]+[-:][0-9]+$/.test(node)) params.set("node-id", node);
  params.set("embed-host", "athena");
  const name = words(slug);
  return {
    kind: "canvas",
    embedUrl: `https://embed.figma.com/${kind}/${key}${slug ? `/${encodeURIComponent(decodeSafe(slug))}` : ""}?${params}`,
    aspect: 16 / 9,
    ...(name ? { title: name } : {}),
    openUrl: `https://www.figma.com/${kind}/${key}${slug ? `/${encodeURIComponent(decodeSafe(slug))}` : ""}${node && params.has("node-id") ? `?node-id=${node}` : ""}`,
    allow: "fullscreen; clipboard-write",
  };
}
