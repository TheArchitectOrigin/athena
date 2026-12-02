/**
 * The server half of `plays`, `library` and `habits` (lib/capabilities/plays.ts, library.ts, habits.ts): what a
 * source's server module implements for each. Adding them to CapabilityImplementations makes defineServer require
 * them from every source whose connections provide them.
 *
 *  - recent: the hourly check's streams (netlify/lib/connectors/media-sync.ts), newest first from a point in time.
 *  - backfill: the history load on connect (netlify/lib/connectors/backfill.ts), page by page. The manifest says
 *    `loadsHistory` when it has one.
 *  - importer: a file connection's import (netlify/lib/days/importer.ts), the same object as the server module's own.
 *
 * One object usually serves several capabilities: a stream's entries are plays, its `watchRead` titles are library.
 */
import type { HistoryBackfill } from "../../netlify/lib/connectors/backfill";
import type { RecentSync } from "../../netlify/lib/connectors/media-sync";
import type { ImportServer } from "../../netlify/lib/days/importer";

export interface StreamsSource {
  recent?: RecentSync;
  backfill?: HistoryBackfill;
  importer?: ImportServer;
}

/** A source's plays: at least one way in. */
export type PlaysSource = StreamsSource & ({ recent: RecentSync } | { backfill: HistoryBackfill } | { importer: ImportServer });
/** Its titles for Watch & read: the same streams' `watchRead`, or its import's `library`. */
export type LibrarySource = PlaysSource;
/** Its habits: the hourly check, or an import. */
export type HabitsSource = Pick<StreamsSource, "recent" | "importer"> & ({ recent: RecentSync } | { importer: ImportServer });

declare module "../../netlify/lib/sources" {
  interface CapabilityImplementations {
    plays: PlaysSource;
    library: LibrarySource;
    habits: HabitsSource;
  }
}
