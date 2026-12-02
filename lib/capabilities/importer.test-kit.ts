/**
 * The contract kit for a file import (lib/capabilities/importer.ts). A source's own test runs it on a made-up file:
 *
 *   const { days, records } = await importerContract({ manifest, importer, files: [{ name, text }] });
 *
 * It checks that the importer belongs to its manifest and takes the file it says it takes; that the file is read in
 * the owner's zone and up to their today; that what the device would send survives the server's check unchanged;
 * that each day's records fit the plays, habits and library contracts, with the same ids each time; and that the
 * server's check refuses what doesn't fit.
 */
import assert from "node:assert/strict";
import type { SourceManifest } from "../sources/types";
import { ImportInputError, type ImportContext, type ImportDay, type Importer, type ImportRecords, type NamedText } from "./importer";
import { checkRead } from "./plays.test-kit";

export interface ImporterKitOptions<D extends ImportDay> {
  manifest: SourceManifest;
  importer: Importer<D>;
  /** A made-up file, as the device reads it. */
  files: NamedText[];
  ctx?: Partial<ImportContext>;
}

export async function importerContract<D extends ImportDay>(o: ImporterKitOptions<D>): Promise<{ days: D[]; records: ImportRecords[] }> {
  const { manifest: m, importer } = o;
  assert.ok(m.importer, `${m.id}: the manifest has an importer`);
  assert.equal(importer.source, m.id, `${m.id}: the importer is its source's`);
  assert.ok(m.connections.some((c) => c.via === "import"), `${m.id}: a file connection`);

  const best = Math.max(...o.files.map((f) => importer.sniff(f.name, f.text.slice(0, 4000))));
  assert.ok(best >= 0.5, `${m.id}: sniffs its own file (${best})`);
  assert.ok(m.importer!.accepts.ext.some((e) => o.files.some((f) => f.name.toLowerCase().endsWith(`.${e}`))) || o.files.some((f) => !/\.[a-z0-9]+$/i.test(f.name)), `${m.id}: the file is one it accepts`);
  assert.equal(importer.sniff("notes.txt", "Nothing to see here"), 0, `${m.id}: a file that isn't its own`);

  const ctx: ImportContext = { tz: "Europe/London", today: "2026-11-30", ...o.ctx };
  const parsed = await importer.parse(o.files, ctx);
  assert.ok(parsed.days.length, `${m.id}: the file has days`);
  assert.ok(parsed.items > 0, `${m.id}: says how much the file holds`);
  for (const d of parsed.days) assert.ok(d.day <= ctx.today, `${m.id}: ${d.day} is after today, so it's left out`);

  // What the device sends, as JSON, and what the server makes of it.
  const sent = JSON.parse(JSON.stringify(parsed.days)) as unknown[];
  const days = importer.read(sent.slice(0, 100));
  assert.deepEqual(JSON.parse(JSON.stringify(days)), sent.slice(0, 100), `${m.id}: the server's check keeps what the device read`);

  const records = days.map((d) => importer.emit(d));
  checkRead(m, {
    entries: days.flatMap((d, i) => (records[i].entries ?? []).map((entry) => ({ date: d.day, entry }))),
    watchRead: records.flatMap((r) => r.library ?? []),
  });
  for (const r of records) if (r.mood?.mood !== undefined) assert.ok(r.mood.mood >= 1 && r.mood.mood <= 5, `${m.id}: a mood is 1 to 5`);
  const ids = (rs: ImportRecords[]) => rs.flatMap((r) => (r.entries ?? []).map((e) => e.external_id));
  assert.deepEqual(ids(days.map((d) => importer.emit(d))), ids(records), `${m.id}: the same day gives the same ids`);

  for (const bad of [[], "days", [{ day: "2026-02-30" }], [sent[0], sent[0]]]) assert.throws(() => importer.read(bad), ImportInputError, `${m.id}: refuses ${JSON.stringify(bad).slice(0, 60)}`);
  return { days, records };
}
