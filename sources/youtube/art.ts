// YouTube's public art for its video links (lib/art.ts ArtLookup): the sharpest thumbnail a video has. Watch & read
// and Ask's cited videos only: a day's YouTube entries never get art.
import type { ArtLookup } from "../../lib/art";
import { youtubeId } from "../../lib/watch-meta";

/** The widescreen thumbnails YouTube keeps for a video, sharpest first. Not every video has the first two. */
export const youtubeThumbnails = (id: string): string[] => ["maxresdefault", "hq720", "mqdefault"].map((size) => `https://i.ytimg.com/vi/${id}/${size}.jpg`);

const art: ArtLookup = {
  kinds: ["video"],
  fromLink: (url) => youtubeId(url),
  key: (ref) => (/^[\w-]{11}$/.test(ref) ? `yt:${ref}` : null),
  // A missing size is a 404; anything else is thrown for later.
  async fetch(ref, { safeFetch, ArtFetchError }) {
    for (const url of youtubeThumbnails(ref)) {
      try {
        return await safeFetch(url);
      } catch (error) {
        if (error instanceof ArtFetchError && error.reason === "http" && error.message === "404") continue;
        throw error;
      }
    }
    return null;
  },
};
export default art;
