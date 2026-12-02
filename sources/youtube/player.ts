// YouTube's player for its links in a note (lib/embeds.ts, the manifest's `embeds`): a video or a playlist, on
// youtube-nocookie.com, with the start time carried over. YouTube Music's links have none.
import { on, startSeconds, VIDEO_ALLOW, type Player } from "../_shared/players";

const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const YT_LIST = /^[A-Za-z0-9_-]{10,64}$/;

export function youtube(u: URL, host: string): Player | null {
  if (!(on(host, "youtube.com") || host === "youtu.be" || on(host, "youtube-nocookie.com"))) return null;
  if (host === "music.youtube.com") return null;
  const parts = u.pathname.split("/").filter(Boolean);
  let id: string | undefined;
  let shorts = false;
  if (host === "youtu.be") id = parts[0];
  else if (parts[0] === "watch") id = u.searchParams.get("v") ?? undefined;
  else if (["embed", "shorts", "live", "v", "e"].includes(parts[0])) {
    id = parts[1];
    shorts = parts[0] === "shorts";
  }
  const list = u.searchParams.get("list");
  const openUrl = u.toString();
  if (id && YT_ID.test(id)) {
    const start = startSeconds(u.searchParams.get("t") ?? u.searchParams.get("start"));
    const q = start ? `?start=${start}` : "";
    return { kind: "video", embedUrl: `https://www.youtube-nocookie.com/embed/${id}${q}`, aspect: shorts ? 9 / 16 : 16 / 9, openUrl, allow: VIDEO_ALLOW };
  }
  if ((parts[0] === "playlist" || (parts[0] === "embed" && parts[1] === "videoseries")) && list && YT_LIST.test(list)) {
    return { kind: "video", embedUrl: `https://www.youtube-nocookie.com/embed/videoseries?list=${list}`, aspect: 16 / 9, openUrl, allow: VIDEO_ALLOW };
  }
  return null;
}
