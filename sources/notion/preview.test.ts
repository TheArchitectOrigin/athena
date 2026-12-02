// Run: npx tsx --test sources/notion/preview.test.ts
// Notion's link previews: its hosts, and a page from notion-fetch's answer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isNotionUrl, notionPreview } from "./preview";

test("Notion: its fetch answer as a preview, JSON or Markdown-like; its hosts", () => {
  assert.ok(isNotionUrl(new URL("https://www.notion.so/team/Trip-plan-0123abcd")));
  assert.ok(isNotionUrl(new URL("https://acme.notion.site/Handbook-0123")));
  assert.ok(!isNotionUrl(new URL("https://notion.so.evil.example/x")));
  assert.ok(!isNotionUrl(new URL("https://notionsite.example/x")));
  const json = JSON.stringify({ metadata: { type: "page" }, title: "Lisbon trip plan", url: "https://www.notion.so/x", text: "<page url=\"x\">\n# Lisbon trip plan\n\n**Flights** booked for 12 May. [Hotel](https://h.example) near Alfama.\n- Pack the adapter\n</page>" });
  assert.deepEqual(notionPreview(json), { title: "Lisbon trip plan", summary: "Flights booked for 12 May. Hotel near Alfama. Pack the adapter", site_name: "Notion", author: null });
  assert.deepEqual(notionPreview("# Reading list\n\nBooks for the winter."), { title: "Reading list", summary: "Books for the winter.", site_name: "Notion", author: null });
  const long = notionPreview('<page title="Q3 goals">' + "x ".repeat(400) + "</page>")!.summary!;
  assert.ok(long.length <= 300 && long.endsWith("…"), "the summary is cut to 300 characters with an ellipsis");
  assert.equal(notionPreview("no title here"), null);
  assert.equal(notionPreview(JSON.stringify({ error: "not found" })), null);
});
