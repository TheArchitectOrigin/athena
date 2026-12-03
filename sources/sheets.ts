// Written by `npm run sources:index` from the folders in sources/: every source's file import sheet
// (sources/<id>/sheet.ts), each loaded when it's opened, with the account it runs against when it has one.
// App only (lib/sources/sources.test.ts). Don't edit by hand.

type Sheet = () => Promise<{ default(changed?: () => void, account?: unknown): void }>;

export const SOURCE_SHEETS: Readonly<Record<string, Sheet>> = { amazon: () => import("./amazon/sheet"), "apple-music": () => import("./apple-music/sheet"), "apple-notes": () => import("./apple-notes/sheet"), bear: () => import("./bear/sheet"), bearable: () => import("./bearable/sheet"), "day-one": () => import("./day-one/sheet"), daylio: () => import("./daylio/sheet"), evernote: () => import("./evernote/sheet"), goodreads: () => import("./goodreads/sheet"), "google-keep": () => import("./google-keep/sheet"), "google-timeline": () => import("./google-timeline/sheet"), iplayer: () => import("./iplayer/sheet"), loop: () => import("./loop/sheet"), netflix: () => import("./netflix/sheet"), notion: () => import("./notion/sheet"), obsidian: () => import("./obsidian/sheet"), overcast: () => import("./overcast/sheet"), spotify: () => import("./spotify/sheet"), tfl: () => import("./tfl/sheet"), youtube: () => import("./youtube/sheet") };
