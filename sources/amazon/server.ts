// Amazon's import (netlify/lib/days/amazon-import.ts): its days are Kindle, Audible and Prime Video; orders go into
// Purchases with prices sealed, and finished books into Watch & read, each as a part of its own.
import { defineServer } from "../../netlify/lib/sources";
import type { ImportServer } from "../../netlify/lib/days/importer";
import { importFinished, importMedia, importOrders, readFinished, readMediaDays, readOrders, undoImport } from "../../netlify/lib/days/amazon-import";
import type { MediaDay } from "../../lib/amazon-export";
import { amazonImporter } from "./importer";
import manifest from "./manifest";

const importer: ImportServer<MediaDay> = {
  importer: amazonImporter,
  write: (days) => importMedia(days),
  undo: (b) => undoImport(b),
  parts: {
    orders: (b) => importOrders(readOrders(b.orders)),
    media: (b) => importMedia(readMediaDays(b.days)),
    finished: (b) => importFinished(readFinished(b.finished)),
  },
};

export default defineServer(manifest, { importer, capabilities: { plays: { importer }, library: { importer } } });
