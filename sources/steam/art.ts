// Steam's public art for its store links (lib/art.ts ArtLookup): a game's header image, by app id.
import type { ArtLookup } from "../../lib/art";

/** Steam's header image for an app. */
export const steamHeader = (appId: number) => `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg`;

const appId = (ref: string) => {
  const n = Number(ref);
  return Number.isInteger(n) && n > 0 ? n : null;
};

const art: ArtLookup = {
  kinds: ["played", "game"],
  fromLink: (url) => /store\.steampowered\.com\/app\/(\d+)/.exec(url)?.[1] ?? null,
  key: (ref) => (appId(ref) ? `steam:${appId(ref)}` : null),
  async fetch(ref, { safeFetch }) {
    const id = appId(ref);
    return id ? await safeFetch(steamHeader(id)) : null;
  },
};
export default art;
