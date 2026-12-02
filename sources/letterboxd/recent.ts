// Letterboxd's hourly check: the diary (netlify/lib/connectors/media-recent.ts).
import type { RecentSync } from "../../netlify/lib/connectors/media-sync";
import { datedRecent } from "../../netlify/lib/connectors/media-recent";
import { letterboxdRows } from "./backfill";

export const letterboxdRecent: RecentSync = { ...datedRecent("letterboxd", "list_diary", "films", 50, letterboxdRows) };
