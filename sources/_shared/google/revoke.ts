// Google's revoke endpoint, for every Google adapter (Gmail and Calendar, Docs, YouTube): one OAuth client, one family.
import type { SignInRevoker } from "../../../netlify/lib/connectors/direct";

export const googleRevoker: SignInRevoker = {
  family: "google",
  revoke(t, _client, signal) {
    // The refresh token ends the whole grant; an access token alone only itself.
    const token = [t.refresh_token, t.access_token].find((v): v is string => typeof v === "string" && !!v);
    if (!token) return null;
    return fetch("https://oauth2.googleapis.com/revoke", { method: "POST", body: new URLSearchParams({ token }), signal });
  },
};
