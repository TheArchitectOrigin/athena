/**
 * The mail capabilities: `mail` (search and read the owner's email) and `mail.drafts` (save a draft for the owner to
 * check and send). Pure: types, validators, the search reader and what each source's manifest says, shared by the
 * server, the app and the tests.
 *
 * The tools are Gmail's names and shapes, which every mail source answers with (sources/_shared/google/gmail.ts, sources/_shared/microsoft/mail.ts,
 * sources/fastmail/mail.ts), written down here:
 *
 *  - search_threads { query, pageSize, pageToken, view, includeTrash } → MailSearchOut
 *  - get_thread { threadId, messageFormat } → MailThreadOut
 *  - get_message { messageId, messageFormat } → MailMessageOut
 *  - list_labels {} → { labels: [{ id, name, type }] }
 *  - create_draft { to, cc, bcc, subject, body, htmlBody, includeSignature, replyToMessageId } → { id, threadId, viewUrl }
 *
 * Claude writes searches in Gmail's syntax. A source that doesn't speak it reads the search with parseMailQuery into
 * a MailQuery and translates that (Graph's KQL and $filter, a JMAP filter, IMAP SEARCH); Gmail passes the text on.
 *
 * The owner's mail rules (lib/mail-rules.ts) are applied by the driver to every source's replies
 * (netlify/lib/connectors/mail-guard.ts). A source whose labels aren't the ids the rules hold (a folders
 * vocabulary) puts those ids on each message as `ruleLabels`; the driver reads them and takes them off.
 */
import type { SourceManifest } from "../sources/types";
import { SOURCE_MANIFESTS } from "../../sources/index";

// ---------- What a manifest says ----------

/** `capabilities.mail` in a manifest. */
export interface MailOptions {
  /** Gmail's labels (a message has several), or folders (one each), which the rules' label pickers say. */
  vocabulary: "labels" | "folders";
  /** What messages call it: "Gmail", "Outlook", "Fastmail". */
  name: string;
  /** Where the owner's drafts are, when a saved draft has no link of its own. */
  draftsUrl?: string;
}

/** `capabilities["mail.drafts"]`: saving drafts, never sending. */
export interface MailDraftsOptions {
  /**
   * The permission the drafts switch asks for: an OAuth scope (Gmail's gmail.compose, Outlook's Mail.ReadWrite), or
   * Athena's own word in `scope` for a source with no scopes (Fastmail's token has "Make changes" or not).
   */
  scope: string;
}

// ---------- Tools and their replies ----------

export const MAIL_READ_TOOLS = ["search_threads", "get_thread", "get_message", "list_labels"] as const;
export const DRAFT_TOOL = "create_draft";

export const THREAD_VIEWS = ["THREAD_VIEW_UNSPECIFIED", "THREAD_VIEW_MINIMAL", "THREAD_VIEW_METADATA_ONLY", "THREAD_VIEW_IDS_ONLY", "THREAD_VIEW_SUMMARY"] as const;
export const MESSAGE_FORMATS = ["MESSAGE_FORMAT_UNSPECIFIED", "MINIMAL", "FULL_CONTENT", "METADATA_ONLY", "PLAIN_TEXT"] as const;

/** One message, in Gmail's field names. Fields a view or format leaves out are absent. */
export interface MailMessageOut {
  id?: string;
  threadId?: string;
  /** "Name <address>" or the address. */
  sender?: string;
  toRecipients?: string[];
  ccRecipients?: string[];
  subject?: string;
  snippet?: string;
  /** ISO 8601, UTC, to the second. */
  date?: string;
  /** Gmail's label ids, or Gmail-style ones for a folders source: INBOX, SENT, DRAFT, TRASH, SPAM, UNREAD, STARRED… */
  labelIds?: string[];
  /** The body as plain text, quoted earlier replies left out. */
  plaintextBody?: string;
  /** Attachment names; attachments are never read. */
  attachments?: string[];
  /** Where the owner opens it. */
  viewUrl?: string;
  /** Driver only, never shown: the label or folder ids the owner's rules match, when they aren't labelIds. */
  ruleLabels?: string[];
}

export interface MailThreadOut {
  id: string;
  messageCount?: number;
  viewUrl?: string;
  messages?: MailMessageOut[];
}

/** search_threads' reply. `{}` means nothing matched. */
export interface MailSearchOut {
  threads?: MailThreadOut[];
  nextPageToken?: string;
  /** Said when the owner's rules filter this account. */
  note?: string;
}

// ---------- Validators ----------

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const strings = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === "string");

/** Problems with one message against the contract; empty when it fits. */
export function mailMessageProblems(m: unknown): string[] {
  if (!isObj(m)) return ["a message is an object"];
  const out: string[] = [];
  for (const k of ["id", "threadId", "sender", "subject", "snippet", "date", "plaintextBody", "viewUrl"]) if (m[k] !== undefined && typeof m[k] !== "string") out.push(`${k} is a string`);
  for (const k of ["toRecipients", "ccRecipients", "labelIds", "attachments", "ruleLabels"]) if (m[k] !== undefined && !strings(m[k])) out.push(`${k} is a list of strings`);
  if (typeof m.date === "string" && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(m.date)) out.push("date is UTC ISO 8601 to the second");
  return out;
}

/** Problems with a search_threads reply; empty when it fits. */
export function mailSearchProblems(v: unknown): string[] {
  if (!isObj(v)) return ["the reply is an object"];
  if (!Object.keys(v).length) return [];
  if (!Array.isArray(v.threads)) return ["threads is a list"];
  const out: string[] = [];
  if (v.nextPageToken !== undefined && typeof v.nextPageToken !== "string") out.push("nextPageToken is a string");
  for (const t of v.threads) {
    if (!isObj(t) || typeof t.id !== "string" || !t.id) {
      out.push("each thread has an id");
      continue;
    }
    if (t.messages !== undefined) {
      if (!Array.isArray(t.messages)) out.push("messages is a list");
      else for (const m of t.messages) out.push(...mailMessageProblems(m));
    }
  }
  return out;
}

/** Problems with a get_thread reply; empty when it fits. */
export function mailThreadProblems(v: unknown): string[] {
  if (!isObj(v) || typeof v.id !== "string") return ["a thread has an id"];
  if (!Array.isArray(v.messages)) return ["messages is a list"];
  return v.messages.flatMap(mailMessageProblems);
}

// ---------- Searches ----------

/** One term of a search, in the order Claude wrote it. `not`: written with a leading "-". */
export type MailTerm =
  /** A word or "an exact phrase". */
  | { kind: "text"; value: string; not: boolean }
  | { kind: "field"; field: "from" | "to" | "cc" | "bcc" | "subject" | "filename"; value: string; not: boolean }
  | { kind: "attachment"; has: boolean }
  /** after:, newer:, newer_than: */
  | { kind: "after"; at: Date }
  /** before:, older:, older_than: */
  | { kind: "before"; at: Date }
  /** is:unread (on), is:read (off), is:starred or is:flagged, is:important. */
  | { kind: "flag"; flag: "unread" | "starred" | "important"; on: boolean }
  /** category:<tab>: primary or not. */
  | { kind: "category"; primary: boolean }
  /** in: or label: a folder or label by name ("inbox", "sent", "Receipts"). */
  | { kind: "folder"; name: string; not: boolean }
  /** in:anywhere: Trash and Spam too. */
  | { kind: "anywhere"; on: boolean }
  /** OR or AND between the terms either side. */
  | { kind: "join"; op: "OR" | "AND" }
  /** An operator with no structured meaning (list:, rfc822msgid:…): a source searches for its value, or leaves it out. */
  | { kind: "other"; op: string; value: string; not: boolean };

/** A search: the terms, and the text Claude wrote (for a source that speaks Gmail's syntax itself). */
export interface MailQuery {
  terms: MailTerm[];
  text: string;
}

/** A search Athena can't read: a date or span in the wrong form. The message is for Claude. */
export class MailQueryError extends Error {}

const DAY = 86_400_000;

/**
 * A Gmail date (2026/11/05, 2026-11-05, or seconds since 1970) as the instant it starts. Gmail counts whole days in
 * the owner's time zone, which a source may not say, so the earliest that day starts anywhere (UTC+14) for after:,
 * and the latest (UTC−12) for before:. A day either side at most; never too few.
 */
export function gmailDate(raw: string, edge: "after" | "before"): Date {
  if (/^\d{9,11}$/.test(raw)) return new Date(Number(raw) * 1000);
  const m = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(raw);
  if (!m) throw new MailQueryError(`"${raw}" isn't a date Gmail's search takes. Use YYYY/MM/DD`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) + (edge === "after" ? -14 : 12) * 3_600_000);
}

function span(raw: string): number {
  const m = /^(\d+)([hdmy])$/i.exec(raw);
  if (!m) throw new MailQueryError(`"${raw}" isn't a span Gmail's search takes. Use a number and d, m or y, like 2d`);
  return Number(m[1]) * { h: 3_600_000, d: DAY, m: 30 * DAY, y: 365 * DAY }[m[2].toLowerCase() as "h" | "d" | "m" | "y"];
}

const FIELDS = new Set(["from", "to", "cc", "bcc", "subject", "filename"]);

/** Read a search in Gmail's syntax into terms. Throws MailQueryError on a date or span it can't read. */
export function parseMailQuery(text: string, now: Date): MailQuery {
  const terms: MailTerm[] = [];
  const tokens = text.match(/-?[\w]+:"[^"]*"|-?[\w]+:\S+|-?"[^"]*"|\S+/g) ?? [];
  for (const raw of tokens) {
    const not = raw.startsWith("-") && raw.length > 1;
    const t = not ? raw.slice(1) : raw;
    const op = /^([\w]+):(.*)$/.exec(t);
    if (!op) {
      if (t === "OR" || t === "AND") terms.push({ kind: "join", op: t });
      else if (t !== "(" && t !== ")") {
        const word = t.replace(/^\(+|\)+$/g, "").replace(/^"|"$/g, "");
        if (word) terms.push({ kind: "text", value: word, not });
      }
      continue;
    }
    const key = op[1].toLowerCase();
    const value = op[2].replace(/^"|"$/g, "");
    if (FIELDS.has(key)) {
      terms.push({ kind: "field", field: key as "from", value, not });
      continue;
    }
    switch (key) {
      case "has":
        if (value.toLowerCase() === "attachment") terms.push({ kind: "attachment", has: !not });
        break;
      case "after":
      case "newer":
        terms.push({ kind: "after", at: gmailDate(value, "after") });
        break;
      case "before":
      case "older":
        terms.push({ kind: "before", at: gmailDate(value, "before") });
        break;
      case "newer_than":
        terms.push({ kind: "after", at: new Date(now.getTime() - span(value)) });
        break;
      case "older_than":
        terms.push({ kind: "before", at: new Date(now.getTime() - span(value)) });
        break;
      case "is": {
        const v = value.toLowerCase();
        if (v === "unread") terms.push({ kind: "flag", flag: "unread", on: !not });
        else if (v === "read") terms.push({ kind: "flag", flag: "unread", on: not });
        else if (v === "starred" || v === "flagged") terms.push({ kind: "flag", flag: "starred", on: !not });
        else if (v === "important") terms.push({ kind: "flag", flag: "important", on: !not });
        break;
      }
      case "category":
        terms.push({ kind: "category", primary: (value.toLowerCase() === "primary") !== not });
        break;
      case "in":
      case "label": {
        const v = value.toLowerCase();
        // Gmail's chats have no folder anywhere else.
        if (v === "chats" || v === "chat") break;
        if (v === "anywhere") terms.push({ kind: "anywhere", on: !not });
        else terms.push({ kind: "folder", name: value, not });
        break;
      }
      default:
        terms.push({ kind: "other", op: key, value, not });
    }
  }
  return { terms, text };
}

/** A search's terms back in Gmail's syntax: for a source that takes Gmail's syntax, and for tests. */
export function gmailQueryOf(q: Pick<MailQuery, "terms">): string {
  const quote = (v: string) => (/^[^\s"()]+$/.test(v) ? v : `"${v.replace(/"/g, "")}"`);
  const ymd = (d: Date) => `${Math.floor(d.getTime() / 1000)}`;
  return q.terms
    .map((t) => {
      const neg = "not" in t && t.not ? "-" : "";
      switch (t.kind) {
        case "text":
          return `${neg}${quote(t.value)}`;
        case "field":
          return `${neg}${t.field}:${quote(t.value)}`;
        case "attachment":
          return `${t.has ? "" : "-"}has:attachment`;
        case "after":
          return `after:${ymd(t.at)}`;
        case "before":
          return `before:${ymd(t.at)}`;
        case "flag":
          return `${t.on ? "" : "-"}is:${t.flag}`;
        case "category":
          return t.primary ? "category:primary" : "-category:primary";
        case "folder":
          return `${neg}in:${quote(t.name)}`;
        case "anywhere":
          return `${t.on ? "" : "-"}in:anywhere`;
        case "join":
          return t.op;
        case "other":
          return `${neg}${t.op}:${quote(t.value)}`;
      }
    })
    .join(" ");
}

// ---------- Drafts: what core code needs from a mail account ----------

/** A thread as plain text, for writing a reply. */
export interface MailThreadText {
  subject: string;
  text: string;
  replyToMessageId: string | null;
  from: { name: string; email: string } | null;
}

/** What lib/drafts.ts needs from a mail account (mail, mail.drafts): netlify/lib/connectors/gmail-drafts.ts is the real one. */
export interface MailPort {
  /** A thread as plain text, with the message to reply to (the latest from someone else) and who sent it. Null when it isn't there. */
  readThread(connectorId: string, threadId: string): Promise<MailThreadText | null>;
  /** Save a draft; never send. */
  createDraft(connectorId: string, draft: { to: string[]; subject: string; body: string; replyToMessageId?: string }): Promise<{ id: string; url: string | null }>;
  /** A few of the owner's own sent emails (to `to` when given), as plain text, for their voice. Empty when none can be read. */
  sentSamples?(connectorId: string, to: string | null): Promise<string[]>;
}

// ---------- Sources, from the registry ----------

const byId = new Map<string, SourceManifest>(SOURCE_MANIFESTS.map((m) => [m.id, m]));
const opts = <T>(provider: string | undefined, cap: "mail" | "mail.drafts"): T | undefined => (provider ? (byId.get(provider)?.capabilities[cap] as T | undefined) : undefined);

/** Every source that provides mail, in directory order. */
export const MAIL_SOURCES: readonly string[] = SOURCE_MANIFESTS.filter((m) => m.capabilities.mail).map((m) => m.id);

/** Is this a mail source? */
export const isMailSource = (provider: string | undefined): boolean => !!opts<MailOptions>(provider, "mail");

/** Labels or folders: what the rules' pickers say. Undefined for a source that isn't mail. */
export const mailVocabulary = (provider: string | undefined): MailOptions["vocabulary"] | undefined => opts<MailOptions>(provider, "mail")?.vocabulary;

/** "Gmail", "Outlook", "Fastmail"; "your email" for anything else. */
export const mailName = (provider: string | undefined): string => opts<MailOptions>(provider, "mail")?.name ?? "your email";

/** Where the owner's drafts are, for a draft saved without a link. */
export const draftsUrlOf = (provider: string | undefined): string | undefined => opts<MailOptions>(provider, "mail")?.draftsUrl;

/** Every source drafts can be saved to. */
export const DRAFT_SOURCES: readonly string[] = SOURCE_MANIFESTS.filter((m) => m.capabilities["mail.drafts"]).map((m) => m.id);

/** The permission the drafts switch asks for, or undefined when the source can't save drafts. */
export const draftScopeOf = (provider: string | undefined): string | undefined => opts<MailDraftsOptions>(provider, "mail.drafts")?.scope;

/** Has this account been given draft access (lib/drafts.ts)? */
export function canDraft(c: { provider: string; scope: string }): boolean {
  const scope = draftScopeOf(c.provider);
  return !!scope && c.scope.split(/\s+/).includes(scope);
}
