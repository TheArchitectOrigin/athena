// Written by `npm run sources:index` from the folders in sources/: every source's own page in Settings → Services
// (sources/<id>/panel.ts), each loaded when it's opened. App only (lib/sources/sources.test.ts). Don't edit by hand.

import type { SourcePanel } from "../app/src/components/source-settings";

type Panel = () => Promise<{ default: SourcePanel }>;

export const SOURCE_PANELS: Readonly<Record<string, Panel>> = { elevenlabs: () => import("./elevenlabs/panel") };
