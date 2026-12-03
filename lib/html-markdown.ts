/**
 * HTML as Markdown, for notes that arrive as HTML (Evernote's ENML). Reads the HTML note apps write: paragraphs and
 * divs as lines, headings, bold, italic and struck text, links, lists (nested, numbered and to-do), quotes, code,
 * rules and tables. Anything else keeps its text. Pictures and files embedded in the note are handed to the caller,
 * which says what goes in their place; encrypted text is counted and left out.
 *
 * Pure, with no DOM, so the app and the tests read a note the same way.
 */

export interface HtmlMarkdownOptions {
  /** A picture or file in the note (an en-media or img without a web address): what goes in its place, if anything. */
  attachment?: (attrs: Record<string, string>) => string | void;
  /** Encrypted text in the note (Evernote's en-crypt), left out. */
  locked?: () => void;
}

interface El {
  tag: string;
  attrs: Record<string, string>;
  kids: Node[];
}
type Node = El | string;

const VOID = new Set(["br", "hr", "img", "en-media", "en-todo", "input", "meta", "link", "col", "wbr", "area", "base", "source"]);
const SKIP = new Set(["script", "style", "head", "title", "en-crypt"]);
const BLOCK = new Set(["div", "p", "section", "article", "header", "footer", "main", "aside", "nav", "figure", "figcaption", "center", "address", "en-note", "body", "html", "dl", "dd", "dt"]);

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", bull: "•", middot: "·", copy: "©", reg: "®", trade: "™", euro: "€", pound: "£" };

/** HTML's character references as the characters they stand for. */
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : all;
    }
    return NAMED[e.toLowerCase()] ?? all;
  });
}

function attrsOf(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of raw.matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) out[m[1].toLowerCase()] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? "");
  return out;
}

/** The HTML as a tree, forgiving of tags left open or closed twice. */
function parse(html: string): El {
  const root: El = { tag: "#root", attrs: {}, kids: [] };
  const stack: El[] = [root];
  const src = html.replace(/<!--[\s\S]*?-->|<!\[CDATA\[|\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>/gi, "");
  let skipping = 0;
  for (const m of src.matchAll(/<(\/?)([a-zA-Z][-a-zA-Z0-9:]*)([^>]*)>|([^<]+|<)/g)) {
    const top = stack[stack.length - 1];
    if (m[4] !== undefined) {
      if (!skipping) top.kids.push(m[4]);
      continue;
    }
    const tag = m[2].toLowerCase();
    const closing = m[1] === "/";
    const selfClosing = /\/\s*$/.test(m[3]);
    if (SKIP.has(tag)) {
      if (tag === "en-crypt" && !closing && !skipping) top.kids.push({ tag, attrs: {}, kids: [] });
      if (!selfClosing) skipping += closing ? -1 : 1;
      skipping = Math.max(0, skipping);
      continue;
    }
    if (skipping) continue;
    if (closing) {
      const at = stack.map((e) => e.tag).lastIndexOf(tag);
      if (at > 0) stack.length = at;
      continue;
    }
    const el: El = { tag, attrs: attrsOf(m[3]), kids: [] };
    // A block closes the inline tags left open around it, as browsers do.
    if (isBlock(el)) while (stack.length > 1 && !isBlock(stack[stack.length - 1])) stack.pop();
    stack[stack.length - 1].kids.push(el);
    if (!VOID.has(tag) && !selfClosing) stack.push(el);
  }
  return root;
}

const escapeLabel = (s: string) => s.replace(/([\\[\]])/g, "\\$1");

/** A run of inline content as Markdown, on one or more lines (a <br> starts a new one). */
function inline(nodes: Node[], o: HtmlMarkdownOptions, pre = false): string {
  let out = "";
  for (const n of nodes) {
    if (typeof n === "string") {
      const t = decodeEntities(n);
      out += pre ? t : t.replace(/[ \t\r\n\f]+/g, " ");
      continue;
    }
    const inner = () => inline(n.kids, o, pre);
    switch (n.tag) {
      case "br":
        out += "\n";
        break;
      case "b":
      case "strong":
        out += wrap(inner(), "**");
        break;
      case "i":
      case "em":
        out += wrap(inner(), "*");
        break;
      case "s":
      case "strike":
      case "del":
        out += wrap(inner(), "~~");
        break;
      case "code":
      case "tt":
        out += pre ? inner() : wrap(inner(), "`");
        break;
      case "a": {
        const text = inner();
        const href = n.attrs.href ?? "";
        out += /^(https?|mailto):/i.test(href) && text.trim() ? `[${escapeLabel(text.trim())}](${href.replace(/[\s)]/g, (c) => encodeURIComponent(c))})` : text;
        break;
      }
      case "img": {
        const src = n.attrs.src ?? "";
        if (/^https?:/i.test(src)) out += `![${escapeLabel(n.attrs.alt ?? "")}](${src})`;
        else out += o.attachment?.(n.attrs) || "";
        break;
      }
      case "en-media":
        out += o.attachment?.(n.attrs) || "";
        break;
      case "en-crypt":
        o.locked?.();
        break;
      case "en-todo":
        out += n.attrs.checked === "true" ? "\u0000x" : "\u0000 ";
        break;
      case "input":
        if ((n.attrs.type ?? "").toLowerCase() === "checkbox") out += "checked" in n.attrs ? "\u0000x" : "\u0000 ";
        break;
      default:
        out += isBlock(n) ? `\n${blocks([n], o).join("\n\n")}\n` : inner();
    }
  }
  return out;
}

/** Emphasis around text, outside its spaces, and none around nothing. */
function wrap(s: string, mark: string): string {
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s)!;
  return m[2] ? `${m[1]}${mark}${m[2]}${mark}${m[3]}` : s;
}

const isBlock = (n: Node): n is El => typeof n !== "string" && (BLOCK.has(n.tag) || /^(h[1-6]|ul|ol|li|blockquote|pre|hr|table|tr|td|th|thead|tbody)$/.test(n.tag));

/** Lines tidied: no trailing spaces, a to-do mark at a line's start made a task. */
function lines(s: string): string {
  return s
    .split("\n")
    .map((l) => l.replace(/[ \t]+$/g, "").replace(/^\s+/, ""))
    .map((l) => (l.startsWith("\u0000") ? `- [${l[1]}] ${l.slice(2).trim()}` : l.replace(/\u0000(.)/g, (_, c: string) => `[${c}] `)))
    .join("\n")
    .trim();
}

function list(el: El, o: HtmlMarkdownOptions, depth: number): string {
  const ordered = el.tag === "ol";
  let i = 0;
  const pad = "  ".repeat(depth);
  const out: string[] = [];
  for (const k of el.kids) {
    if (typeof k === "string") continue;
    if (k.tag === "ul" || k.tag === "ol") {
      out.push(list(k, o, depth + 1));
      continue;
    }
    if (k.tag !== "li") continue;
    i++;
    const own = k.kids.filter((c) => typeof c === "string" || (c.tag !== "ul" && c.tag !== "ol"));
    const nested = k.kids.filter((c): c is El => typeof c !== "string" && (c.tag === "ul" || c.tag === "ol"));
    let text = lines(inline(own, o)).replace(/\n+/g, " ");
    const task = /^- \[([ x])\] /.exec(text);
    const marker = task ? `- [${task[1]}]` : ordered ? `${i}.` : "-";
    if (task) text = text.slice(task[0].length);
    out.push(`${pad}${marker} ${text}`.trimEnd());
    for (const n of nested) out.push(list(n, o, depth + 1));
  }
  return out.filter(Boolean).join("\n");
}

function table(el: El, o: HtmlMarkdownOptions): string {
  const rows: string[][] = [];
  const walk = (e: El) => {
    for (const k of e.kids) {
      if (typeof k === "string") continue;
      if (k.tag === "tr") rows.push(k.kids.filter((c): c is El => typeof c !== "string" && (c.tag === "td" || c.tag === "th")).map((c) => lines(inline(c.kids, o)).replace(/\n+/g, " ").replace(/\|/g, "\\|")));
      else walk(k);
    }
  };
  walk(el);
  if (!rows.length) return "";
  const width = Math.max(...rows.map((r) => r.length));
  const row = (r: string[]) => `| ${Array.from({ length: width }, (_, i) => r[i] ?? "").join(" | ")} |`;
  return [row(rows[0]), `| ${Array(width).fill("---").join(" | ")} |`, ...rows.slice(1).map(row)].join("\n");
}

/** Block content as Markdown blocks. Consecutive inline content forms one block. */
function blocks(nodes: Node[], o: HtmlMarkdownOptions): string[] {
  const out: string[] = [];
  let run: Node[] = [];
  const flush = () => {
    const t = lines(inline(run, o));
    if (t) out.push(t);
    run = [];
  };
  for (const n of nodes) {
    if (!isBlock(n)) {
      run.push(n);
      continue;
    }
    flush();
    const h = /^h([1-6])$/.exec(n.tag);
    if (h) {
      const t = lines(inline(n.kids, o)).replace(/\n+/g, " ");
      if (t) out.push(`${"#".repeat(Number(h[1]))} ${t}`);
    } else if (n.tag === "ul" || n.tag === "ol") {
      const t = list(n, o, 0);
      if (t) out.push(t);
    } else if (n.tag === "blockquote") {
      const t = blocks(n.kids, o).join("\n\n");
      if (t) out.push(t.split("\n").map((l) => (l ? `> ${l}` : ">")).join("\n"));
    } else if (n.tag === "pre") {
      const t = inline(n.kids, o, true).replace(/^\n+|\n+$/g, "");
      if (t) out.push(`\`\`\`\n${t}\n\`\`\``);
    } else if (n.tag === "hr") out.push("---");
    else if (n.tag === "table") {
      const t = table(n, o);
      if (t) out.push(t);
    } else if (n.tag === "li") {
      const t = list({ tag: "ul", attrs: {}, kids: [n] }, o, 0);
      if (t) out.push(t);
    } else {
      // A block of inline content is one block; one holding blocks gives each of them.
      out.push(...(n.kids.some(isBlock) ? blocks(n.kids, o) : [lines(inline(n.kids, o))].filter(Boolean)));
    }
  }
  flush();
  return out;
}

/** HTML as Markdown: blocks separated by a blank line, a run of to-do lines kept together. */
export function htmlToMarkdown(html: string, o: HtmlMarkdownOptions = {}): string {
  const out = blocks(parse(html).kids, o);
  let md = "";
  out.forEach((b, i) => {
    const tight = i > 0 && /^- \[[ x]\] /.test(b) && /(^|\n)- \[[ x]\] [^\n]*$/.test(out[i - 1]);
    md += i === 0 ? b : tight ? `\n${b}` : `\n\n${b}`;
  });
  return md.replace(/\n{3,}/g, "\n\n").trim();
}
