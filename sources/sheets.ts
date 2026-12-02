// Written by `npm run sources:index` from the folders in sources/: every source's file import sheet
// (sources/<id>/sheet.ts), each loaded when it's opened. App only (lib/sources/sources.test.ts). Don't edit by hand.

type Sheet = () => Promise<{ default: (changed?: () => void) => void }>;

export const SOURCE_SHEETS: Readonly<Record<string, Sheet>> = { amazon: () => import("./amazon/sheet"), "apple-music": () => import("./apple-music/sheet"), bearable: () => import("./bearable/sheet"), daylio: () => import("./daylio/sheet"), iplayer: () => import("./iplayer/sheet"), loop: () => import("./loop/sheet"), overcast: () => import("./overcast/sheet"), spotify: () => import("./spotify/sheet"), tfl: () => import("./tfl/sheet") };
