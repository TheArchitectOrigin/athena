/** How the owner gets to an event: Leave by's default (Settings → Notifications) and each event's own choice. Pure, so manifests can use it. */
export type TravelMode = "transit" | "drive" | "walk" | "cycle";
export const TRAVEL_MODES: readonly TravelMode[] = ["transit", "drive", "walk", "cycle"];
