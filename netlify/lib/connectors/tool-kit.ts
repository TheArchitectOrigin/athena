/**
 * What every direct adapter's tools share: checked arguments (ToolInputError when Claude sends a wrong one),
 * stored OAuth tokens and a PKCE pair for sign-in, and small text helpers (clipping, HTML to plain text).
 */
import { createHash, randomBytes } from "node:crypto";

/** A tool's arguments were wrong: told to the model as a tool error, never the account's problem. */
export class ToolInputError extends Error {}

export interface StoredTokens {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  /** When Athena got it (ms), so expiry can be judged without asking the service. */
  obtained_at?: number;
  scope?: string;
  token_type?: string;
}

export function pkcePair(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

// ---------- Small shared helpers for the tools ----------

/** A tool's arguments, checked. Claude sends them, so nothing is trusted. */
export const arg = {
  str(args: Record<string, unknown>, key: string, opts: { required?: boolean; max?: number } = {}): string | undefined {
    const v = args[key];
    if (v === undefined || v === null || v === "") {
      if (opts.required) throw new ToolInputError(`${key} is required`);
      return undefined;
    }
    if (typeof v !== "string") throw new ToolInputError(`${key} must be a string`);
    if (opts.max && v.length > opts.max) throw new ToolInputError(`${key} is too long`);
    return v;
  },
  int(args: Record<string, unknown>, key: string, opts: { min: number; max: number; fallback: number }): number {
    const v = args[key];
    if (v === undefined || v === null || v === "") return opts.fallback;
    const n = typeof v === "string" ? Number(v) : v;
    if (typeof n !== "number" || !Number.isFinite(n)) throw new ToolInputError(`${key} must be a number`);
    return Math.min(opts.max, Math.max(opts.min, Math.floor(n)));
  },
  bool(args: Record<string, unknown>, key: string): boolean {
    return args[key] === true || args[key] === "true";
  },
  strings(args: Record<string, unknown>, key: string, max = 100): string[] {
    const v = args[key];
    if (v === undefined || v === null) return [];
    const list = typeof v === "string" ? [v] : v;
    if (!Array.isArray(list) || list.some((x) => typeof x !== "string")) throw new ToolInputError(`${key} must be a list of strings`);
    if (list.length > max) throw new ToolInputError(`${key} has too many entries`);
    return (list as string[]).map((s) => s.trim()).filter(Boolean);
  },
  oneOf<T extends string>(args: Record<string, unknown>, key: string, values: readonly T[]): T | undefined {
    const v = arg.str(args, key);
    if (v === undefined) return undefined;
    if (!values.includes(v as T)) throw new ToolInputError(`${key} must be one of ${values.join(", ")}`);
    return v as T;
  },
};

/** Drop empty fields (undefined, null, "", []) so the JSON Claude reads stays short. */
export function clean<T extends Record<string, unknown>>(o: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0)) continue;
    out[k] = v;
  }
  return out as Partial<T>;
}

export const clip = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);

/** Run `fn` over `items`, at most `limit` at a time, keeping their order. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", zwnj: "", zwj: "", shy: "", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", pound: "£", euro: "€", copy: "©", reg: "®", trade: "™", bull: "•", middot: "·" };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === "#") {
      const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : "";
    }
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

/** Tidy plain text: Unix line ends, no invisible padding, no trailing spaces, at most one blank line in a row. */
export function tidyText(s: string): string {
  return s
    .replace(/\r\n?/g, "\n")
    .replace(/[​-‍⁠﻿͏­]/g, "")
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** The most HTML htmlToText reads. Its callers keep 3,000 to 20,000 characters of the result. */
export const MAX_HTML_TO_TEXT = 500_000;

/** Remove every `open … close` span in one forward pass. An opener with no closer is left as it is. */
function dropSpans(s: string, open: string, close: string): string {
  let out = "";
  let at = 0;
  for (;;) {
    const start = s.indexOf(open, at);
    const end = start < 0 ? -1 : s.indexOf(close, start + open.length);
    if (end < 0) return out + s.slice(at);
    out += s.slice(at, start);
    at = end + close.length;
  }
}

/**
 * Rewrite each `<name …>…</name>` element in one forward pass: `swap` gets
 * the opening tag and what's inside, and returns the replacement. Opening
 * tags that fail `only` are left alone without looking for their closer, and
 * once a name has no closer ahead it isn't looked for again, so unclosed
 * tags cost one scan, not one each.
 */
function swapElements(s: string, names: string, swap: (tag: string, inner: string) => string, only?: RegExp): string {
  // [^<>]* stops at the next "<": a run of "<a <a <a" is read once.
  const opener = new RegExp(`<(${names})\\b[^<>]*>`, "gi");
  const unclosed = new Set<string>();
  let out = "";
  let at = 0;
  for (let m = opener.exec(s); m; m = opener.exec(s)) {
    const name = m[1].toLowerCase();
    if (unclosed.has(name) || (only && !only.test(m[0]))) continue;
    const closer = new RegExp(`</${name}\\s*>`, "gi");
    closer.lastIndex = opener.lastIndex;
    const c = closer.exec(s);
    if (!c) {
      unclosed.add(name);
      continue;
    }
    out += s.slice(at, m.index) + swap(m[0], s.slice(opener.lastIndex, c.index));
    at = opener.lastIndex = closer.lastIndex;
  }
  return out + s.slice(at);
}

/**
 * HTML (an email body, a calendar description) as readable text: blocks and
 * line breaks kept, scripts, styles and comments dropped, links written out
 * when they're short enough to be useful (tracking and booking links matter
 * for orders and trips).
 *
 * The input is third-party text, so it is capped first and every step is a
 * single forward pass: no pattern here can be made to rescan.
 */
export function htmlToText(html: string): string {
  const capped = html.length > MAX_HTML_TO_TEXT ? html.slice(0, MAX_HTML_TO_TEXT) : html;
  const noBlocks = swapElements(dropSpans(capped, "<!--", "-->"), "script|style|head|title|noscript", () => "");
  const HREF = /\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;
  const s = swapElements(noBlocks, "a", (tag, inner) => {
    const h = HREF.exec(tag)!;
    const href = decodeEntities(h[1] ?? h[2] ?? h[3] ?? "").trim();
    const text = tidyText(decodeEntities(inner.replace(/<[^<>]+>/g, " ")));
    if (!/^https?:\/\//i.test(href) || href.length > 300 || !text || text === href) return text || "";
    return `${text} (${href})`;
  }, HREF)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li\b[^<>]*>/gi, "\n- ")
    .replace(/<\/?(p|div|tr|table|h[1-6]|ul|ol|blockquote|section|article|header|footer|hr)\b[^<>]*>/gi, "\n")
    .replace(/<\/t[dh]\s*>/gi, " ")
    .replace(/<[^<>]+>/g, "");
  return tidyText(decodeEntities(s));
}
