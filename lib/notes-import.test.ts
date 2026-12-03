// Notes from another app's export: the shared reading and checking (lib/notes-import.ts).
// Run: npx tsx --test lib/notes-import.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  Attachments,
  MAX_NOTES_PER_REQUEST,
  MAX_NOTE_CHARS,
  MAX_REQUEST_CHARS,
  NoteIndex,
  batchNotes,
  clampFolder,
  cutBody,
  dropTitleHeading,
  exportRoot,
  folderName,
  importFile,
  importFileKeys,
  importLink,
  importLinkKeys,
  inlineTags,
  isoTime,
  filesName,
  keepable,
  mimeOf,
  readLinked,
  readNotes,
  renderLinks,
  rewriteMarkdownLinks,
  splitFrontMatter,
  uniqueTags,
} from "./notes-import";

test("front matter: values, inline lists and dash lists; none leaves the text as it was", () => {
  const { data, body } = splitFrontMatter("---\ntitle: \"Garden plan\"\ntags: [garden, spring]\naliases:\n  - Allotment\n  - 'Plot 12'\ncreated: 2024-03-02\n---\n# Garden plan\nBeans.");
  assert.deepEqual(data, { title: "Garden plan", tags: ["garden", "spring"], aliases: ["Allotment", "Plot 12"], created: "2024-03-02" });
  assert.equal(body, "# Garden plan\nBeans.");
  assert.deepEqual(splitFrontMatter("No front matter\n---\nhere"), { data: {}, body: "No front matter\n---\nhere" });
});

test("inline tags: outside code, nested with /, and never a bare number or a heading", () => {
  const body = "# Heading\nIdeas for #work/clients and #reading.\nIssue #42 is fixed.\n`#notatag` and\n```\n#alsonot\n```\nSee https://example.com/page#anchor";
  assert.deepEqual(inlineTags(body), ["work/clients", "reading"]);
  assert.deepEqual(uniqueTags(["#Work", "work", " reading list ", ""]), ["Work", "reading-list"]);
});

test("import links: written, found and rendered as links or words", () => {
  const body = `See ${importLink("Plan [draft]", "Projects/Plan.md")} and ${importLink("Gone", "Missing.md")}.`;
  assert.deepEqual(importLinkKeys(body), ["Projects/Plan.md", "Missing.md"]);
  const ids: Record<string, string> = { "Projects/Plan.md": "11111111-1111-4111-8111-111111111111" };
  assert.equal(renderLinks(body, (k) => ids[k]), "See [Plan \\[draft\\]](athena://note/11111111-1111-4111-8111-111111111111) and Gone.");
  assert.equal(renderLinks(body, () => null), "See Plan [draft] and Gone.");
});

test("folders: names Athena takes, cut to three deep", () => {
  assert.equal(folderName("Work / Clients › 2024"), "Work - Clients - 2024");
  assert.equal(folderName("   "), "Untitled");
  assert.equal(folderName("x".repeat(80)).length, 60);
  assert.deepEqual(clampFolder(["A", "B", "C", "D"]), { folder: ["A", "B", "C"], deep: true });
  assert.deepEqual(clampFolder(["A"]), { folder: ["A"], deep: false });
});

test("an export's root: a wrapper folder comes off, a vault's own top folders stay", () => {
  assert.equal(exportRoot(["Vault/.obsidian/app.json", "Vault/Notes/a.md"]), "Vault");
  assert.equal(exportRoot(["Vault/Notes/a.md", "Vault/Notes/b.md"]), "Vault/Notes");
  assert.equal(exportRoot(["a.md", "Folder/b.md"]), "");
  assert.equal(exportRoot([]), "");
});

test("finding a linked note: by path, from the linking note's folder, or by its name, nearest first", () => {
  const index = new NoteIndex(["Home.md", "Work/Plan.md", "Home/Plan.md", "Work/Deep/Notes.md"]);
  assert.equal(index.find("Plan", "Work/Today.md"), "Work/Plan.md");
  assert.equal(index.find("Plan", "Other.md"), "Home/Plan.md");
  assert.equal(index.find("Work/Deep/Notes.md", "Home.md"), "Work/Deep/Notes.md");
  assert.equal(index.find("../Plan.md", "Work/Deep/Notes.md"), "Work/Plan.md");
  assert.equal(index.find("Nowhere", "Home.md"), null);
  assert.equal(index.find("Nope/Plan", "Home.md"), null);
});

test("Markdown links: to a note becomes an import link, to a file is what the caller makes of it, to the web stays", () => {
  const seen: string[] = [];
  const out = rewriteMarkdownLinks("[Plan](Plan%20B.md) ![photo](img/a.png) [doc](files/x.pdf) [site](https://example.com) [top](#top)", {
    from: "Notes/Today.md",
    note: (href) => (href === "Plan B.md" ? "Notes/Plan B.md" : null),
    attachment: (path, name) => (seen.push(`${path}=${name}`), path.endsWith(".png") ? "[pic]" : ""),
  });
  assert.equal(out, `${importLink("Plan", "Notes/Plan B.md")} [pic]  [site](https://example.com) [top](#top)`);
  assert.deepEqual(seen, ["img/a.png=photo", "files/x.pdf=doc"]);
});

test("pictures: found by path or name, kept ones a note's to bring, the rest counted once as staying behind", () => {
  const a = new Attachments(["Notes/img/a.png", "attachments/b.jpg", "attachments/clip.mp3", "attachments/unused.png"]);
  const own = new Set<string>();
  assert.equal(a.take("img/a.png", "photo", "Notes/Today.md", own), importFile("photo", "Notes/img/a.png"));
  assert.equal(a.take("b.jpg", "b.jpg", "Other.md", own), importFile("b.jpg", "attachments/b.jpg"));
  assert.equal(a.take("clip.mp3", "clip", "Other.md", own), "");
  assert.equal(a.take("missing.png", "x", "Other.md", own), "");
  assert.equal(a.take("missing.png", "x", "Other.md", own), "");
  assert.deepEqual([...own], ["Notes/img/a.png", "attachments/b.jpg"]);
  // clip.mp3 (a kind Athena doesn't keep), unused.png (on no note) and missing.png (not in the export).
  assert.equal(a.behind, 3);
  assert.equal(keepable("a.HEIC"), true);
  assert.equal(keepable("a.mov"), false);
  assert.equal(mimeOf("scan.pdf"), "application/pdf");
});

test("a picture's place: nothing in the first pass, a line naming it in the links pass once it came over", () => {
  const body = `Before ${importFile("Photo *1*", "img/a.png")} after ${importFile("b.jpg", "b.jpg")}.`;
  assert.deepEqual(importFileKeys(body), ["img/a.png", "b.jpg"]);
  assert.equal(renderLinks(body, () => null), "Before  after .");
  assert.equal(renderLinks(body, () => null, (p) => p === "img/a.png"), "Before *a.png, in Files* after .");
  assert.equal(renderLinks(importFile("x", "photos/IMG_1.HEIC"), () => null, () => true), "*IMG\\_1.jpg, in Files*");
  assert.equal(filesName("scans/receipt.pdf"), "receipt.pdf");
  assert.deepEqual(readLinked([{ key: "a", body: "x", files: ["img/a.png"] }]), [{ key: "a", body: "x", files: ["img/a.png"] }]);
  assert.throws(() => readLinked([{ key: "a", body: "x", files: "img/a.png" }]), /files/);
});

test("small things: a repeated title heading, long bodies and times", () => {
  assert.equal(dropTitleHeading("# Trip\nPack.", "trip"), "Pack.");
  assert.equal(dropTitleHeading("# Other\nPack.", "Trip"), "# Other\nPack.");
  const long = cutBody("a".repeat(MAX_NOTE_CHARS + 10));
  assert.ok(long.cut && long.body.endsWith("*The rest of this note was too long to import.*\n"));
  const now = new Date("2026-06-01T00:00:00Z");
  assert.equal(isoTime("2024-03-02", now), "2024-03-02T12:00:00.000Z");
  assert.equal(isoTime("2027-01-01", now), undefined);
  assert.equal(isoTime("not a date", now), undefined);
  assert.equal(isoTime("1970-01-01", now), undefined);
});

test("batches stay under the request limits and keep every note once, in order", () => {
  const notes = Array.from({ length: 250 }, (_, i) => ({ key: `n${i}`, title: `Note ${i}`, body: i === 5 ? "x".repeat(599_500) : "body" }));
  const batches = batchNotes(notes);
  assert.deepEqual(batches.flat().map((n) => n.key), notes.map((n) => n.key));
  assert.ok(batches.every((b) => b.length <= MAX_NOTES_PER_REQUEST));
  assert.ok(batches.every((b) => b.reduce((k, n) => k + n.body.length + n.title.length + n.key.length + 200, 0) <= MAX_REQUEST_CHARS));
  assert.ok(batches.some((b) => b[0].key === "n5"), "a big note starts a request of its own");
});

test("the server's check: what the device sent, cleaned, and refused when it doesn't fit", () => {
  const now = new Date("2026-06-01T00:00:00Z");
  const [n] = readNotes([{ key: " a.md ", title: "  Plan\n B ", body: "Hi\u0000", folder: ["Work/Old"], tags: ["#Work", "work"], created: "2024-01-02" }], now);
  assert.deepEqual(n, { key: "a.md", title: "Plan B", body: "Hi", folder: ["Work-Old"], tags: ["Work"], created: "2024-01-02T12:00:00.000Z" });
  assert.throws(() => readNotes([]), /at least one/);
  assert.throws(() => readNotes([{ key: "a", title: "x", body: "" }, { key: "a", title: "y", body: "" }]), /twice/);
  assert.throws(() => readNotes([{ key: "a", title: "x", body: "", folder: ["1", "2", "3", "4"] }]), /3 deep/);
  assert.throws(() => readNotes([{ key: "a", title: "x", body: 4 }]), /body is text/);
  assert.throws(() => readNotes(Array.from({ length: MAX_NOTES_PER_REQUEST + 1 }, (_, i) => ({ key: `k${i}`, title: "t", body: "" }))), /at most/);
  assert.deepEqual(readLinked([{ key: "a", body: "x" }]), [{ key: "a", body: "x", files: [] }]);
  assert.throws(() => readLinked([{ key: "", body: "x" }]), /key/);
});
