// Hosts: every outside host Athena's code calls is one a manifest declares. A source's code calls only the hosts in
// its own manifest's `hosts` (its live sockets are among them), and core code (lib/, netlify/, app/src/) calls only
// hosts some manifest declares, or one on CORE_ALLOWED with why.
//
// It reads the URLs written in string literals (http, https, ws and wss). A literal is a link, not a call, when what
// holds it says so (a `website`, an `authorizeUrl`, a function `postLink`: LINK below), or when its file only builds
// links (a player, a maps app's directions). Placeholder hosts (example.com) and XML namespaces aren't calls.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { SOURCE_MANIFESTS } from "../../sources/index";
import { CORE_CONNECT } from "../../scripts/sources-index";
import { LATEST_RELEASE_API } from "../../app/src/lib/version";

const ROOT = join(import.meta.dirname, "..", "..");

/** What holds a link for people to open, not an address Athena calls. Matched against the name of what holds it. */
const LINK =
  /website|link|href|page|authori[sz]e|consent|scope|player|embed|share|profile|permalink|open|redirect|docs?$|help|^web|signup|portal|console|dashboard|terms|privacy|guide|placeholder|label|title|^sub$|text|message|about|directions|^to$|frames|setup|steps|heads_up|watch|store$|place|entry|view|address|^BAD_|^ns$|_NS$|NS$/i;
/** Files in a source's folder that only build links or are the app's: a player, a maps app, an entry's link, a mark. */
const LINK_FILES = /(^|\/)(players?|embeds|directions|entries|mark|file-mark|sheet|panel)\.ts$/;
const PLACEHOLDER = /(^|\.)example(\.(com|org|net))?$|\.(test|invalid|localhost)$|^localhost$/;
/** XML namespaces: names, never fetched. */
const NAMESPACES = new Set(["www.w3.org", "schemas.openxmlformats.org"]);
const URL_IN = /\b(?:https?|wss?):\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)/gi;

export interface HostLiteral {
  host: string;
  line: number;
  /** The name of what holds it: a variable, a property, "fn:<name>" for a function's return, "call:<name>" for an argument. */
  holder: string;
}

/** What holds a literal: the nearest variable, property or parameter, the function returning it, or the call it's passed to. */
function holderOf(node: ts.Node): string {
  let c: ts.Node = node;
  while (c.parent) {
    const p = c.parent;
    if (ts.isVariableDeclaration(p) || ts.isPropertyAssignment(p) || ts.isParameter(p) || ts.isPropertyDeclaration(p)) return p.name.getText();
    if (ts.isCallExpression(p) || ts.isNewExpression(p)) {
      const e = p.expression;
      const name = ts.isIdentifier(e) ? e.text : ts.isPropertyAccessExpression(e) ? e.name.text : "";
      if (name === "URL") {
        c = p;
        continue;
      }
      return `call:${name}`;
    }
    if (ts.isReturnStatement(p) || (ts.isArrowFunction(p) && p.body === c)) {
      let f: ts.Node | undefined = p;
      while (f && !ts.isFunctionLike(f)) f = f.parent;
      if (!f) return "";
      const named = (f as ts.FunctionLikeDeclaration).name?.getText();
      const outer = f.parent && (ts.isVariableDeclaration(f.parent) || ts.isPropertyAssignment(f.parent)) ? f.parent.name.getText() : "";
      if (named || outer) return `fn:${named || outer}`;
      c = f;
      continue;
    }
    if (ts.isBlock(p) || ts.isSourceFile(p)) return "";
    c = p;
  }
  return "";
}

/** The URL hosts written in a file's string literals, comments left out. */
export const hostLiterals = (file: string): HostLiteral[] => literalsIn(readFileSync(file, "utf8"));

function literalsIn(code: string): HostLiteral[] {
  const sf = ts.createSourceFile("x.ts", code, ts.ScriptTarget.Latest, true);
  const out: HostLiteral[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) {
      const at = ts.isTemplateHead(n) ? n.parent : ts.isTemplateMiddle(n) || ts.isTemplateTail(n) ? n.parent.parent : n;
      for (const m of n.text.matchAll(URL_IN)) out.push({ host: m[1].toLowerCase(), line: sf.getLineAndCharacterOfPosition(n.getStart()).line + 1, holder: holderOf(at) });
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

/** A literal Athena may call: not a link, a placeholder or a namespace. */
export const isCall = (l: HostLiteral): boolean => !PLACEHOLDER.test(l.host) && !NAMESPACES.has(l.host) && (l.holder.startsWith("call:") || !LINK.test(l.holder.replace(/^fn:/, "")));

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) files(p, out);
    else if (p.endsWith(".ts") && !p.endsWith(".d.ts")) out.push(p);
  }
  return out;
}

const SKIP = /\.test\.ts$|\.test-kit\.ts$|(^|\/)fixtures\//;

/** The hosts a source's code calls that its manifest doesn't declare, as "<file>:<line> <host>". */
export function undeclaredInSource(m: { id: string; hosts: readonly string[]; connections: ReadonlyArray<{ via: string }> }, root = ROOT): string[] {
  if (m.hosts.includes("*")) return []; // the owner's own server: any host
  const dir = join(root, "sources", m.id);
  // An MCP account's host is the address the owner adds; a manifest's other addresses are links for people.
  const checksUrl = !m.connections.some((c) => c.via === "mcp" || c.via === "import" || c.via === "email");
  const out: string[] = [];
  for (const f of files(dir)) {
    const r = relative(dir, f);
    if (SKIP.test(r) || LINK_FILES.test(r)) continue;
    for (const l of hostLiterals(f)) {
      if (m.hosts.includes(l.host) || !isCall(l)) continue;
      if (r === "manifest.ts" && !(checksUrl && l.holder === "url")) continue;
      out.push(`sources/${m.id}/${r}:${l.line} ${l.host}`);
    }
  }
  return out;
}

/** Links in a source's code that LINK can't tell from a call (an item's `url`), by file, with why. */
const SOURCE_LINKS: Array<[file: string, host: string, reason: string]> = [
  ["sources/github/server.ts", "github.com", "a pull request's link"],
  ["sources/netflix/preset.ts", "www.netflix.com", "the account's address, never fetched"],
  ["sources/notion/rules.ts", "www.notion.so", "a page's link"],
  ["sources/trakt/backfill.ts", "trakt.tv", "a film's or a show's link"],
  ["sources/youtube/backfill.ts", "www.youtube.com", "a video's link"],
];

test("a source's code calls only the hosts its manifest declares", () => {
  const links = new Set(SOURCE_LINKS.map(([f, h]) => `${f} ${h}`));
  const found = SOURCE_MANIFESTS.flatMap((m) => undeclaredInSource(m));
  const extra = found.filter((x) => !links.has(x.replace(/:\d+ /, " ")));
  assert.deepEqual(extra, [], "add the host to the manifest's `hosts`; if it's a link for people, name what holds it for what it is (a `website`, a `...Link`)");
  const seen = new Set(found.map((x) => x.replace(/:\d+ /, " ")));
  assert.deepEqual([...links].filter((k) => !seen.has(k)), [], "no longer there: take it out of SOURCE_LINKS");
});

/** Moving into sources/ in another branch: each line goes once its file has moved. Not checked for staleness. */
const MOVING = new Set<string>();

/**
 * Hosts core code calls that no manifest declares, by file, with why. A host a source calls belongs in its manifest;
 * a line here is for Athena's own services and pages.
 */
const CORE_ALLOWED: Array<[file: string, host: string, reason: string]> = [
  ["app/src/lib/version.ts", "api.github.com", "Check for updates: Athena's latest release, from GitHub's API"],
  ["lib/community-site.ts", "athena-community.netlify.app", "the Community catalogue every Athena reads unless ATHENA_CATALOGUE_URL names another"],
  ["lib/skill-fetch.ts", "api.github.com", "a skill the owner links on GitHub, read through its contents API"],
  // Sample mode's made-up answers: links shown in the app, never fetched.
  ["app/src/components/ask-answer.ts", "github.com", "sample mode's answers"],
  ["app/src/components/ask-answer.ts", "linear.app", "sample mode's answers"],
  ["app/src/components/ask-answer.ts", "mail.google.com", "sample mode's answers"],
  ["app/src/components/ask-answer.ts", "notes.granola.ai", "sample mode's answers"],
  ["app/src/components/ask-answer.ts", "trakt.tv", "sample mode's answers"],
  ["app/src/components/ask-answer.ts", "www.gov.uk", "sample mode's answers"],
  ["app/src/db/documents.ts", "www.notion.so", "sample mode's pages"],
  ["app/src/db/skills.ts", "github.com", "sample mode's skills"],
  ["app/src/components/about-settings.ts", "github.com", "the repository's page, opened from About"],
  ["app/src/lib/version.ts", "github.com", "the release page and the README's Updating section, opened from About"],
  ["lib/team-share.ts", "github.com", "a shared folder's link on GitHub, made tidy, not fetched"],
];

test("core code calls only hosts a manifest declares, or ones CORE_ALLOWED lists", () => {
  const declared = new Set(SOURCE_MANIFESTS.flatMap((m) => m.hosts));
  const found = new Set<string>();
  for (const dir of ["lib", "netlify", "app/src"])
    for (const f of files(join(ROOT, dir))) {
      const r = relative(ROOT, f);
      if (SKIP.test(r) || /\/sample-|sources-golden/.test(r)) continue;
      for (const l of hostLiterals(f)) if (!declared.has(l.host) && isCall(l)) found.add(`${r} ${l.host}`);
    }
  const allowed = new Set(CORE_ALLOWED.map(([f, h]) => `${f} ${h}`));
  assert.equal(allowed.size, CORE_ALLOWED.length, "one line per file and host");
  const extra = [...found].filter((k) => !allowed.has(k)).sort();
  assert.deepEqual(extra, [], "a source's host goes in its manifest's `hosts`; anything else goes in CORE_ALLOWED with why");
  const gone = [...allowed].filter((k) => !found.has(k) && !MOVING.has(k.split(" ")[0]));
  assert.deepEqual(gone, [], "no longer called there: take it out of CORE_ALLOWED");
});

test("connect-src lets the app reach Athena's own browser hosts, the update check's included, and each is on CORE_ALLOWED", () => {
  const csp = /connect-src ([^;"]*)/.exec(readFileSync(join(ROOT, "netlify.toml"), "utf8"))?.[1].split(" ") ?? [];
  assert.ok(csp.includes(`https://${new URL(LATEST_RELEASE_API).host}`), "the update check's host is in connect-src (npm run sources:index)");
  const allowed = new Set(CORE_ALLOWED.map(([, h]) => h));
  for (const [host] of CORE_CONNECT) assert.ok(allowed.has(host), `${host}: on CORE_CONNECT, so CORE_ALLOWED says which file calls it`);
});

test("the link and call rules read literals as they should", () => {
  const read = (code: string) => literalsIn(code).map((l) => `${l.host} ${isCall(l) ? "call" : "link"}`);
  assert.deepEqual(read('const BASE = "https://api.example.org";'), ["api.example.org link"], "a placeholder is never a call");
  assert.deepEqual(read('const API = "https://api.service.test.com/v1";'), ["api.service.test.com call"]);
  assert.deepEqual(read("const r = await fetch(`https://api.service.io/v1/${id}`);"), ["api.service.io call"]);
  assert.deepEqual(read("const AUTHORIZE_URL = 'https://auth.service.io/oauth';"), ["auth.service.io link"]);
  assert.deepEqual(read("const x = { website_url: `https://service.io/u/${id}` };"), ["service.io link"]);
  assert.deepEqual(read("function postLink(id) { return `https://service.io/p/${id}`; }"), ["service.io link"]);
  assert.deepEqual(read("const u = new URL('https://api.service.io/search');"), ["api.service.io call"]);
});
