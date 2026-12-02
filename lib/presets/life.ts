/**
 * Habits, money and home: Habitify, Monzo, Starling and Octopus Energy,
 * reached through their own APIs (netlify/lib/connectors/{habitify,octopus}-direct.ts,
 * sources/{monzo,starling}/adapter.ts), GETs only. Their manifests are in
 * sources/ (habitify, monzo, starling, octopus). Which are sealed comes from
 * their capabilities (lib/capabilities/home.ts isSealedSync).
 *
 *  - Habitify: the owner's API key (Habitify → Settings → API key). The Life
 *    log turns each habit's day into a `habit` entry.
 *  - Monzo: the owner's own app at developers.monzo.com (confidential, so it
 *    gets refresh tokens). Monzo asks for approval in its app, and gives the
 *    full history only in the 5 minutes after that; then 90 days.
 *  - Starling: a personal access token with account:read and transaction:read.
 *  - Octopus Energy: the API key, plus the electricity meter's MPAN and
 *    serial, the gas meter's MPRN and serial, or both (octopus-meters.ts).
 *
 * Money and home figures are sealed (lib/money.ts) and read by Athena itself
 * in the Home collection's hourly runs, with no model (money-sync.ts,
 * netlify/lib/home/home-run.ts): their tools are never offered to Claude.
 */
import { OCTOPUS_API_URL } from "./octopus-meters";

export { OCTOPUS_API_URL };

export type LifeProvider = "habitify" | "monzo" | "starling" | "octopus";

export const HABITIFY_API_URL = "https://api.habitify.me";
export const MONZO_API_URL = "https://api.monzo.com";
export const STARLING_API_URL = "https://api.starlingbank.com/api/v2";

/** Monzo has no OAuth scopes: an app sees what the owner approves in the Monzo app. */
export const MONZO_SCOPE = "";
export const STARLING_SCOPES = ["account:read", "transaction:read"];

export const MONEY_SEALED = "Athena encrypts what you spent and where, and shows it only to you: on the Money page, and on Days if you turn it on in Settings → Days. It never reads your balance and never moves money.";
