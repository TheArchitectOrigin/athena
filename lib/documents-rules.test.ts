// Run: npx tsx --test lib/documents-rules.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DOC_MIME,
  DRIVE_FILES_URL,
  FOLDER_MIME,
  docsLink,
  googleDocsRequestProblem,
  inlineSpans,
  markdownToDocsRequests,
} from "./documents-rules";

test("Markdown becomes one insert plus heading, list and text styles", () => {
  const reqs = markdownToDocsRequests("# Design review\n\nWith **Priya** and [the brief](https://example.com/b)\n\n- one\n- two\n\n1. first\n- [ ] call Tom\n\n---\nSee [@Priya](athena://person/11111111-1111-4111-8111-111111111111)");
  const insert = reqs[0] as { insertText: { location: { index: number }; text: string } };
  assert.equal(insert.insertText.location.index, 1);
  assert.equal(insert.insertText.text, "Design review\nWith Priya and the brief\none\ntwo\nfirst\ncall Tom\nSee Priya\n");
  const json = JSON.stringify(reqs);
  assert.match(json, /"namedStyleType":"HEADING_1"/);
  assert.match(json, /"bold":true/);
  assert.match(json, /"link":\{"url":"https:\/\/example.com\/b"\}/);
  assert.doesNotMatch(json, /athena:\/\//);
  const bullets = reqs.filter((r) => "createParagraphBullets" in r) as Array<{ createParagraphBullets: { range: { startIndex: number; endIndex: number }; bulletPreset: string } }>;
  assert.deepEqual(
    bullets.map((b) => b.createParagraphBullets.bulletPreset),
    ["BULLET_DISC_CIRCLE_SQUARE", "NUMBERED_DECIMAL_ALPHA_ROMAN", "BULLET_CHECKBOX"],
  );
  // "one\ntwo\n" is one list: from after the heading and paragraph to the end of "two".
  const text = insert.insertText.text;
  const from = 1 + text.indexOf("one");
  assert.deepEqual(bullets[0].createParagraphBullets.range, { startIndex: from, endIndex: from + "one\ntwo\n".length });
  // Bold covers exactly "Priya".
  const bold = reqs.find((r) => "updateTextStyle" in r && JSON.stringify(r).includes("bold")) as { updateTextStyle: { range: { startIndex: number; endIndex: number } } };
  assert.equal(text.slice(bold.updateTextStyle.range.startIndex - 1, bold.updateTextStyle.range.endIndex - 1), "Priya");
});

test("indexes count UTF-16 code units, as Google does", () => {
  const reqs = markdownToDocsRequests("😀 **b**");
  const style = reqs.find((r) => "updateTextStyle" in r) as { updateTextStyle: { range: { startIndex: number } } };
  assert.equal(style.updateTextStyle.range.startIndex, 1 + "😀 ".length);
  assert.deepEqual(markdownToDocsRequests("\n\n"), []);
});

test("inline spans: italic underscores don't split snake_case", () => {
  assert.deepEqual(inlineSpans("a snake_case_name"), [{ text: "a snake_case_name" }]);
  assert.deepEqual(inlineSpans("_yes_"), [{ text: "yes", italic: true }]);
});

const FOLDER = "folderAAAAAAAAAA";
const DOC = "docBBBBBBBBBBBBBB";
const owned = new Set([FOLDER, DOC]);

test("Google: only Athena's folder, docs inside it, and edits to its own docs", () => {
  const ok = (r: Parameters<typeof googleDocsRequestProblem>[0]) => googleDocsRequestProblem(r, owned);
  assert.equal(ok({ method: "GET", url: `${DRIVE_FILES_URL}?q=${encodeURIComponent(`mimeType='${FOLDER_MIME}' and name='Athena' and trashed=false`)}` }), null);
  assert.equal(ok({ method: "POST", url: `${DRIVE_FILES_URL}?fields=id`, body: { name: "Athena", mimeType: FOLDER_MIME } }), null);
  assert.equal(ok({ method: "POST", url: `${DRIVE_FILES_URL}?fields=id,webViewLink`, body: { name: "Design review", mimeType: DOC_MIME, parents: [FOLDER] } }), null);
  assert.equal(ok({ method: "POST", url: `https://docs.googleapis.com/v1/documents/${DOC}:batchUpdate`, body: { requests: [{ insertText: { location: { index: 1 }, text: "x" } }] } }), null);
  assert.equal(ok({ method: "GET", url: `https://docs.googleapis.com/v1/documents/${DOC}` }), null);
  assert.equal(ok({ method: "PATCH", url: `${DRIVE_FILES_URL}/${DOC}`, body: { trashed: true } }), null);
  assert.equal(ok({ method: "PATCH", url: `${DRIVE_FILES_URL}/${DOC}`, body: { name: "Design review v2" } }), null);
  assert.equal(ok({ method: "GET", url: `https://docs.googleapis.com/v1/documents/${DOC}?fields=body.content(endIndex)` }), null);
});

test("Google: anything else is refused", () => {
  const no = (r: Parameters<typeof googleDocsRequestProblem>[0]) => assert.notEqual(googleDocsRequestProblem(r, owned), null, JSON.stringify(r));
  const other = "someoneElsesDoc123";
  no({ method: "GET", url: DRIVE_FILES_URL });
  no({ method: "GET", url: `${DRIVE_FILES_URL}?q=name%3D'Taxes'` });
  no({ method: "GET", url: `https://docs.googleapis.com/v1/documents/${other}` });
  no({ method: "POST", url: `https://docs.googleapis.com/v1/documents/${other}:batchUpdate`, body: { requests: [{ insertText: {} }] } });
  no({ method: "POST", url: `https://docs.googleapis.com/v1/documents/${DOC}:batchUpdate`, body: { requests: [{ replaceAllText: {} }] } });
  no({ method: "POST", url: `https://docs.googleapis.com/v1/documents/${DOC}:batchUpdate`, body: { requests: [{ insertText: {}, deleteContentRange: {} }] } });
  no({ method: "PATCH", url: `${DRIVE_FILES_URL}/${other}`, body: { trashed: true } });
  no({ method: "PATCH", url: `${DRIVE_FILES_URL}/${DOC}`, body: { trashed: true, name: "x" } });
  no({ method: "PATCH", url: `${DRIVE_FILES_URL}/${DOC}`, body: { parents: ["x"] } });
  no({ method: "PATCH", url: `${DRIVE_FILES_URL}/${other}`, body: { name: "x" } });
  no({ method: "PATCH", url: `${DRIVE_FILES_URL}/${DOC}?addParents=x`, body: { trashed: true } });
  no({ method: "POST", url: `${DRIVE_FILES_URL}`, body: { name: "x", mimeType: DOC_MIME, parents: ["rootFolder1234"] } });
  no({ method: "POST", url: `${DRIVE_FILES_URL}`, body: { name: "Other", mimeType: FOLDER_MIME } });
  no({ method: "POST", url: `${DRIVE_FILES_URL}`, body: { name: "x", mimeType: "application/pdf", parents: [FOLDER] } });
  no({ method: "POST", url: `${DRIVE_FILES_URL}/${DOC}/copy`, body: {} });
  no({ method: "GET", url: `http://www.googleapis.com/drive/v3/files?q=x` });
  no({ method: "GET", url: `https://evil.example/drive/v3/files` });
});

test("Google: a link is only shown when it's the doc's own", () => {
  assert.equal(docsLink(`https://docs.google.com/document/d/${DOC}/edit?usp=drivesdk`, DOC), `https://docs.google.com/document/d/${DOC}/edit?usp=drivesdk`);
  assert.equal(docsLink("https://evil.example/x", DOC), `https://docs.google.com/document/d/${DOC}/edit`);
  assert.equal(docsLink(`https://docs.google.com/document/d/${other()}/edit`, DOC), `https://docs.google.com/document/d/${DOC}/edit`);
});
const other = () => "otherCCCCCCCCCCC";
