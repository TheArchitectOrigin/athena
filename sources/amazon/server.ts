// Amazon's import (sources/amazon/orders.ts): its days are Kindle, Audible and Prime Video; orders go into
// Purchases with prices sealed, and finished books into Watch & read, each as a part of its own.
import { defineServer } from "#netlify/lib/sources";
import { importProvenance, type ImportServer } from "#netlify/lib/days/importer";
import { importFinished, importMedia, importOrders, readFinished, readMediaDays, readOrders, undoImport } from "./orders";
import type { MediaDay } from "#lib/amazon-export";
import { amazonImporter } from "./importer";
import manifest from "./manifest";

const importer: ImportServer<MediaDay> = {
  importer: amazonImporter,
  write: (days, ctx) => importMedia(days, { provenance: importProvenance(ctx) }),
  undo: (b) => undoImport(b),
  parts: {
    orders: (b, ctx) => importOrders(readOrders(b.orders), { provenance: importProvenance(ctx) }),
    media: (b, ctx) => importMedia(readMediaDays(b.days), { provenance: importProvenance(ctx) }),
    finished: (b, ctx) => importFinished(readFinished(b.finished), { provenance: importProvenance(ctx) }),
  },
};

export default defineServer(manifest, { importer, capabilities: { plays: { importer }, library: { importer } } });
