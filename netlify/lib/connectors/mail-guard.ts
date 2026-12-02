/**
 * The owner's mail rules (lib/mail-rules.ts): the mail capability's driver.
 * guardMail checks every mail source's replies against them, whatever the
 * route (mcp-client.ts callTool). An opened account carries them too
 * (MailGuard), so Athena's own adapters (sources/_shared/google/gmail.ts, sources/_shared/microsoft/mail.ts,
 * sources/fastmail/mail.ts) can put them in the search and count what they keep out.
 */
import type { Connector } from "../../../lib/connectors";
import { FILTERED_NOTE, REFUSED_NOTE, hasRules, keepsMessage, reachesOwner, threadKept, type MailLabel, type MailPreview, type MailRules, type RuleMessage } from "../../../lib/mail-rules";
import { ToolInputError } from "./tool-kit";

export interface MailGuard {
  /** Null when the account has no rules. */
  rules: MailRules | null;
  /** Rules are stored but couldn't be opened here: every mail tool refuses. */
  unreadable: boolean;
  /** Threads (Gmail) or conversations (Outlook) the rules kept out since the account opened. Ids only, never sent anywhere. */
  skipped: Set<string>;
}

export function mailGuard(connector: Pick<Connector, "mail_rules" | "mail_rules_unreadable">): MailGuard {
  return { rules: hasRules(connector.mail_rules) ? connector.mail_rules : null, unreadable: !!connector.mail_rules_unreadable, skipped: new Set() };
}

/** The rules to apply, or null for none. Refuses when they exist but can't be read: never read without them. */
export function activeRules(guard: MailGuard | undefined): MailRules | null {
  if (guard?.unreadable) throw new ToolInputError("The owner's email rules can't be read on this server, so Athena won't read this account's email here.");
  return guard?.rules ?? null;
}

/** How many threads the rules kept out since the account opened. */
export const skippedCount = (guard: MailGuard | undefined) => guard?.skipped.size ?? 0;

/** What an opened Gmail or Outlook account offers the settings page and the runner, beside its tools. */
export interface MailAccount {
  /** Labels or folders the owner can pick for a rule. */
  labels(): Promise<MailLabel[]>;
  /** The last 24 hours under these rules, from counts and senders only. */
  preview(rules: MailRules): Promise<MailPreview>;
  /** Threads the rules kept out since the account opened. */
  skipped(): number;
  /** The rules the account opened with: the driver (guardMail) checks replies against them and counts what it keeps out. */
  guard?: MailGuard;
}

// ---------- The driver: the rules on every mail source's replies ----------

interface OutMessage {
  sender?: unknown;
  subject?: unknown;
  labelIds?: unknown;
  ruleLabels?: unknown;
  threadId?: unknown;
}

const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);

/** A message in the contract's JSON (lib/capabilities/mail.ts) as the rules see it: ruleLabels when the source gave them. */
const outView = (m: OutMessage): RuleMessage => ({
  from: typeof m.sender === "string" ? m.sender : "",
  subject: typeof m.subject === "string" ? m.subject : "",
  labels: Array.isArray(m.ruleLabels) ? list(m.ruleLabels) : list(m.labelIds),
});

/** ruleLabels are for the driver: never shown. */
function shown<T extends OutMessage>(m: T): Omit<T, "ruleLabels"> {
  const { ruleLabels: _, ...rest } = m;
  return rest;
}

type Call = (name: string, args: Record<string, unknown>) => Promise<{ text: string; isError: boolean }>;

/**
 * The owner's mail rules on one mail tool call, for any mail source on any route (mcp-client.ts callTool). The
 * source's reply is checked in the contract's JSON (sender, subject, labelIds or ruleLabels): a thread whose messages
 * never reached the owner, or a message the rules skip, never reaches the model, and a reply that can't be read is
 * refused, never passed on. `pushDown` (the source's mail implementation) puts the rules in the search itself, for a
 * server Athena can't change, so pages still fill; Athena's own adapters do that themselves (and count what they keep out).
 */
export async function guardMail(
  guard: MailGuard,
  name: string,
  args: Record<string, unknown>,
  call: Call,
  opts: { pushDown?: (query: string, rules: MailRules) => string } = {},
): Promise<{ text: string; isError: boolean }> {
  if (name !== "search_threads" && name !== "get_thread" && name !== "get_message") return call(name, args);
  let rules: MailRules | null;
  try {
    rules = activeRules(guard);
  } catch (error) {
    return { text: (error as Error).message, isError: true };
  }
  if (!rules) return strip(await call(name, args));
  if (name === "search_threads") {
    // Ids alone can't be checked: ask for the messages, check them, then give back ids.
    const idsOnly = args.view === "THREAD_VIEW_IDS_ONLY";
    const query = typeof args.query === "string" ? args.query : "";
    const r = await call(name, { ...args, ...(opts.pushDown ? { query: opts.pushDown(query, rules) } : {}), ...(idsOnly ? { view: "THREAD_VIEW_MINIMAL" } : {}) });
    if (r.isError) return r;
    let data: { threads?: Array<{ id?: unknown; messages?: OutMessage[] }> } & Record<string, unknown>;
    try {
      data = JSON.parse(r.text);
    } catch {
      return { text: REFUSED_NOTE, isError: true };
    }
    if (!data || typeof data !== "object") return { text: REFUSED_NOTE, isError: true };
    if (!Array.isArray(data.threads)) return Object.keys(data).length ? { text: REFUSED_NOTE, isError: true } : r;
    const threads = data.threads.flatMap((t) => {
      const kept = threadKept(Array.isArray(t.messages) ? t.messages : [], outView, rules);
      if (!kept) {
        if (typeof t.id === "string") guard.skipped.add(t.id);
        return [];
      }
      return [idsOnly ? { id: t.id } : { ...t, messages: kept.map(shown) }];
    });
    return { text: JSON.stringify({ ...data, threads, note: FILTERED_NOTE }), isError: false };
  }
  const r = await call(name, args);
  if (r.isError) return r;
  try {
    const data = JSON.parse(r.text) as { messages?: OutMessage[] } & OutMessage;
    if (name === "get_thread") {
      const kept = threadKept(Array.isArray(data.messages) ? data.messages : [], outView, rules);
      return kept ? { text: JSON.stringify({ ...data, messages: kept.map(shown) }), isError: false } : { text: REFUSED_NOTE, isError: true };
    }
    const view = outView(data);
    if (!keepsMessage(view, rules)) return { text: REFUSED_NOTE, isError: true };
    // A message that didn't reach the owner itself can still be in a thread that did (a reply filed away).
    if (!reachesOwner(view, rules)) {
      if (typeof data.threadId !== "string") return { text: REFUSED_NOTE, isError: true };
      const thread = await call("get_thread", { threadId: data.threadId, messageFormat: "MINIMAL" });
      const messages = thread.isError ? [] : ((JSON.parse(thread.text) as { messages?: OutMessage[] }).messages ?? []);
      if (!messages.some((m) => reachesOwner(outView(m), rules))) return { text: REFUSED_NOTE, isError: true };
    }
    return { text: JSON.stringify(shown(data)), isError: false };
  } catch {
    return { text: REFUSED_NOTE, isError: true };
  }
}

/** A reply with no rules to apply: only the driver's own field taken out. */
function strip(r: { text: string; isError: boolean }): { text: string; isError: boolean } {
  if (r.isError || !r.text.includes('"ruleLabels"')) return r;
  try {
    const data = JSON.parse(r.text) as { threads?: Array<{ messages?: OutMessage[] }>; messages?: OutMessage[] } & OutMessage;
    const out = shown({ ...data, ...(data.messages ? { messages: data.messages.map(shown) } : {}), ...(data.threads ? { threads: data.threads.map((t) => ({ ...t, ...(t.messages ? { messages: t.messages.map(shown) } : {}) })) } : {}) });
    return { text: JSON.stringify(out), isError: false };
  } catch {
    return r;
  }
}
