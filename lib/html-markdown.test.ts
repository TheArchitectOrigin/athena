// HTML as Markdown (lib/html-markdown.ts), on the HTML note apps write.
// Run: npx tsx --test lib/html-markdown.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeEntities, htmlToMarkdown } from "./html-markdown";

test("Evernote's lines, emphasis, links and to-dos", () => {
  const enml = `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE en-note SYSTEM "http://xml.evernote.com/pub/enml2.dtd">
<en-note><div><b>Packing</b> for the <i>coast</i> &amp; back</div><div><br/></div>
<div><en-todo checked="true"/>Sun cream</div><div><en-todo/>Towels</div>
<div>See <a href="https://example.com/tides?a=1&amp;b=2">the tide times</a> and <a href="evernote:///view/1/s1/abc/abc/">Trip plan</a>.</div>
<en-media type="image/png" hash="0f"/><en-crypt cipher="AES">secret</en-crypt></en-note>`;
  let files = 0;
  let locked = 0;
  assert.equal(
    htmlToMarkdown(enml, { attachment: () => void files++, locked: () => locked++ }),
    "**Packing** for the *coast* & back\n\n- [x] Sun cream\n- [ ] Towels\n\nSee [the tide times](https://example.com/tides?a=1&b=2) and Trip plan.",
  );
  assert.equal(files, 1);
  assert.equal(locked, 1);
});

test("headings, nested lists, quotes, code, rules and tables", () => {
  const html = `<h2>Plan</h2><ul><li>One<ul><li>One a</li></ul></li><li><s>Two</s></li></ul><ol><li>First</li><li>Second</li></ol>
<blockquote><p>Said once.</p></blockquote><pre><code>let x = 1;
  x++;</code></pre><hr/><table><tr><th>Day</th><th>Tide</th></tr><tr><td>Mon</td><td>06:10 | high</td></tr></table>`;
  assert.equal(
    htmlToMarkdown(html),
    "## Plan\n\n- One\n  - One a\n- ~~Two~~\n\n1. First\n2. Second\n\n> Said once.\n\n```\nlet x = 1;\n  x++;\n```\n\n---\n\n| Day | Tide |\n| --- | --- |\n| Mon | 06:10 \\| high |",
  );
});

test("forgiving of tags left open, closed twice or unknown; scripts and styles dropped", () => {
  assert.equal(htmlToMarkdown("<div>Open <b>bold<div>Next</div></span></div><style>p{}</style><script>x()</script><custom>kept</custom>"), "Open **bold**\n\nNext\n\nkept");
  assert.equal(htmlToMarkdown(""), "");
});

test("character references", () => {
  assert.equal(decodeEntities("&lt;a&gt; &#163;5 &#x20AC;6 &nbsp;&unknown;"), "<a> £5 €6  &unknown;");
});
