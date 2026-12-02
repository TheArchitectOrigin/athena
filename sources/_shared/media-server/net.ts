// Shared by Plex and Jellyfin (sources/plex/, sources/jellyfin/): the owner's own media server, reached at its address.
import { assertPublicHost } from "../../../netlify/lib/connectors/icons";

/** The check that a server address is public (icons.ts). Tests swap it, since they can't look names up. */
export const mediaServerNet = { assertPublic: assertPublicHost };
