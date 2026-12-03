// Evernote's .enex export as notes (./importer.ts), on a made-up notebook.
// Run: npx tsx --test sources/evernote/evernote.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { enexTime, parseEvernote, sniffEvernote } from "./importer";

const now = new Date("2026-06-01T00:00:00Z");
const note = (title: string, body: string, extra = "") =>
  `<note><title>${title}</title><content><![CDATA[<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE en-note SYSTEM "http://xml.evernote.com/pub/enml2.dtd"><en-note>${body}</en-note>]]></content><created>20240302T091530Z</created>${extra}</note>`;
const enex = `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE en-export SYSTEM "http://xml.evernote.com/pub/evernote-export4.dtd"><en-export application="Evernote">
${note("Trip &amp; tides", "<div>Pack <b>sun cream</b>.</div><div><en-todo checked=\"true\"/>Book ferry</div><en-media type=\"image/png\" hash=\"ab\"/>", "<tag>travel</tag><tag>coast trip</tag><resource><data encoding=\"base64\">QUJD</data><mime>image/png</mime></resource>")}
${note("Trip &amp; tides", "<div>A second note with the same title.</div>")}
${note("", "")}
</en-export>`;

test("a notebook: notes as Markdown in a folder named after it, with their tags and dates", () => {
  const p = parseEvernote([{ path: "Holidays.enex", text: enex }], now);
  assert.equal(p.notes.length, 2);
  const [first, second] = p.notes;
  assert.equal(first.title, "Trip & tides");
  assert.equal(first.body, "Pack **sun cream**.\n\n- [x] Book ferry");
  assert.deepEqual(first.folder, ["Holidays"]);
  assert.deepEqual(first.tags, ["travel", "coast-trip"]);
  assert.equal(first.created, "2024-03-02T09:15:30Z".replace("Z", ".000Z"));
  assert.notEqual(first.key, second.key);
  assert.deepEqual(p.left, { attachments: 1, databases: 0, empty: 1, cut: 0, deep: 0, trashed: 0, locked: 0 });
});

test("one file exported from everything has no notebook to name", () => {
  const p = parseEvernote([{ path: "Evernote.enex", text: enex }], now);
  assert.deepEqual(p.notes[0].folder, []);
});

test("times and telling an export apart", () => {
  assert.equal(enexTime("20240302T091530Z"), "2024-03-02T09:15:30Z");
  assert.equal(enexTime("yesterday"), undefined);
  assert.ok(sniffEvernote("Holidays.enex", "") > 0.5);
  assert.ok(sniffEvernote("export.xml", "<en-export application") > 0.5);
  assert.equal(sniffEvernote("vault.zip", ""), 0);
});
