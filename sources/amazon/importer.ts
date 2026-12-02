// Amazon's data export (Request your data), read on the device in the owner's zone (lib/amazon-export.ts). Its days
// are Kindle reading, Audible listening and Prime Video watching, `<day>:<ASIN>`; orders and finished titles go in
// their own parts (sources/amazon/server.ts).
import { ImportInputError, readDays, text, type Importer } from "../../lib/capabilities/importer";
import { amazonEntries, AMAZON_SOURCES } from "../../lib/day-imports";
import { parseAmazonExport, type MediaDay, type MediaItem, type MediaSource } from "../../lib/amazon-export";

const fail = (m: string) => new ImportInputError(m);
const KEY = /^[\p{L}\p{N}_:.-]{1,160}$/u;
const SOURCES: readonly string[] = AMAZON_SOURCES;

export const amazonImporter: Importer<MediaDay> = {
  source: "amazon",
  sniff: (name) => (/(^|\/)(Kindle|Digital-Ordering|Retail\.OrderHistory|Audible|Digital\.PrimeVideo)[^/]*\.(csv|json)$/i.test(name) ? 0.9 : /amazon|your ?orders/i.test(name) ? 0.6 : 0),
  async parse(files, o) {
    const p = await parseAmazonExport(files, { tz: o.tz, today: o.today, locale: o.locale });
    return { days: p.days, items: p.days.reduce((n, d) => n + d.items.length, 0) };
  },
  read: (raw) =>
    readDays<MediaDay>(raw, (o, d) => {
      if (!Array.isArray(o.items) || !o.items.length) throw fail(`days: ${d} has nothing in it`);
      return {
        d: {
          day: d,
          items: o.items.map((i): MediaItem => {
            const it = (i ?? {}) as Record<string, unknown>;
            const source = SOURCES.includes(it.source as string) ? (it.source as MediaSource) : null;
            const key = typeof it.key === "string" && KEY.test(it.key) ? it.key : "";
            const title = text(it.title, 300);
            if (!source || !key || !title) throw fail(`days: ${d} has something without a source, id or title`);
            const subtitle = text(it.subtitle, 200);
            const minutes = typeof it.minutes === "number" && Number.isFinite(it.minutes) && it.minutes >= 1 && it.minutes <= 1440 ? Math.round(it.minutes) : undefined;
            return { source, key, title, ...(subtitle ? { subtitle } : {}), ...(minutes ? { minutes } : {}), ...(it.show === true ? { show: true } : {}) };
          }),
        },
        n: o.items.length,
      };
    }),
  emit: (d) => ({ entries: amazonEntries(d) }),
};
