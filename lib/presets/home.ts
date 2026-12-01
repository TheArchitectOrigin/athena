/**
 * Home: appliances Athena reads itself, without MCP.
 *
 * Home Connect (Bosch, Siemens, Neff, Gaggenau): the official API at
 * api.home-connect.com, read-only (netlify/lib/connectors/homeconnect-direct.ts).
 * The owner registers their own app at developer.home-connect.com and signs
 * in; Athena asks for IdentifyAppliance and Monitor only, never Control or
 * Settings, so it can see what an appliance is doing and can't start, stop
 * or change anything. Its manifest is sources/home-connect/.
 */
export const HOME_CONNECT_API_URL = "https://api.home-connect.com";
export const HOME_CONNECT_AUTHORIZE_URL = `${HOME_CONNECT_API_URL}/security/oauth/authorize`;
export const HOME_CONNECT_TOKEN_URL = `${HOME_CONNECT_API_URL}/security/oauth/token`;
/** Which appliances there are, and what each is doing. Not Control or Settings. */
export const HOME_CONNECT_SCOPE = "IdentifyAppliance Monitor";
/** The Days source for a finished programme. */
export const HOME_CONNECT_SOURCE = "home_connect";
