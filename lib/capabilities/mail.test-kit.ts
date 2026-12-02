/**
 * The mail contract kit: what every mail source's test runs (sources/<id>/<id>.test.ts). The source builds a stand-in
 * for its own API from MAILBOX below (made-up people and addresses only), and hands the kit its tools wrapped in the
 * driver (mail-guard.ts guardMail), so the owner's rules are checked the way callTool checks them.
 *
 * It checks the replies' shapes against lib/capabilities/mail.ts, that the rules keep mail out by sender, by label or
 * folder and by the inbox, that the driver's own field (ruleLabels) never reaches the model, and, for a source that
 * saves drafts, that a draft outside the allowed shape is refused.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { NO_RULES, type MailLabel, type MailRules } from "../mail-rules";
import { mailMessageProblems, mailSearchProblems, mailThreadProblems, parseMailQuery } from "./mail";

/** One made-up message. `folder` is where the source files it: the inbox, a folder or label called News, or archived. */
export interface KitMessage {
  id: string;
  threadId: string;
  from: string;
  fromName: string;
  to: string;
  subject: string;
  folder: "inbox" | "news" | "archive";
  date: string;
  body: string;
}

/** The mailbox every source's stand-in serves. */
export const MAILBOX: readonly KitMessage[] = [
  { id: "m1", threadId: "t1", from: "priya@example.com", fromName: "Priya Shah", to: "owner@example.com", subject: "Lunch on Friday", folder: "inbox", date: "2026-11-05T09:00:00Z", body: "Shall we try the new place on Friday?" },
  { id: "m2", threadId: "t2", from: "digest@news.example", fromName: "Weekly Digest", to: "owner@example.com", subject: "This week's digest", folder: "news", date: "2026-11-04T08:00:00Z", body: "Five things worth reading." },
  { id: "m3", threadId: "t3", from: "orders@shop.example", fromName: "Shop", to: "owner@example.com", subject: "Your receipt", folder: "archive", date: "2026-11-03T07:00:00Z", body: "Order 1042, paid." },
];

type Reply = { text: string; isError: boolean };

export interface MailKitSubject {
  /** The source's id, for test names. */
  source: string;
  /** One tool call through the driver, with these rules on the account. */
  call(name: string, args: Record<string, unknown>, rules: MailRules): Promise<Reply>;
  /** The News folder or label as the rules' picker gives it (an id the source knows). */
  news: MailLabel;
  /** For a source that saves drafts: create_draft on the adapter with drafts on, never through a real API. */
  draft?(args: Record<string, unknown>): Promise<Reply>;
}

const json = (r: Reply) => {
  assert.equal(r.isError, false, r.text);
  return JSON.parse(r.text) as Record<string, unknown>;
};
const ids = (r: Reply) => ((json(r).threads as Array<{ id: string }> | undefined) ?? []).map((t) => t.id).sort();

/** Register the contract's tests for one mail source. */
export function mailContract(s: MailKitSubject): void {
  const rules = (r: Partial<MailRules>): MailRules => ({ ...NO_RULES, ...r });

  test(`${s.source}: search_threads, get_thread and get_message answer in the contract's shape`, async () => {
    const search = json(await s.call("search_threads", {}, NO_RULES));
    assert.deepEqual(mailSearchProblems(search), []);
    assert.deepEqual(ids({ text: JSON.stringify(search), isError: false }), ["t1", "t2", "t3"]);
    const thread = json(await s.call("get_thread", { threadId: "t1" }, NO_RULES));
    assert.deepEqual(mailThreadProblems(thread), []);
    const [first] = thread.messages as Array<Record<string, unknown>>;
    assert.match(String(first.sender), /priya@example\.com/);
    assert.match(String(first.plaintextBody), /new place on Friday/);
    const message = json(await s.call("get_message", { messageId: "m1" }, NO_RULES));
    assert.deepEqual(mailMessageProblems(message), []);
    assert.equal(message.subject, "Lunch on Friday");
  });

  test(`${s.source}: the owner's rules keep mail out by sender, by ${s.news.name} and by the inbox`, async () => {
    const shop = rules({ skip_senders: ["shop.example"] });
    assert.deepEqual(ids(await s.call("search_threads", {}, shop)), ["t1", "t2"]);
    assert.equal((await s.call("get_thread", { threadId: "t3" }, shop)).isError, true);
    assert.equal((await s.call("get_message", { messageId: "m3" }, shop)).isError, true);
    assert.deepEqual(ids(await s.call("search_threads", {}, rules({ only_labels: [s.news] }))), ["t2"]);
    assert.deepEqual(ids(await s.call("search_threads", {}, rules({ skip_labels: [s.news] }))), ["t1", "t3"]);
    assert.deepEqual(ids(await s.call("search_threads", {}, rules({ inbox_only: true }))), ["t1"]);
    // Ids alone are checked too.
    assert.deepEqual(ids(await s.call("search_threads", { view: "THREAD_VIEW_IDS_ONLY" }, shop)), ["t1", "t2"]);
  });

  test(`${s.source}: the driver's own field never reaches the model`, async () => {
    for (const r of [NO_RULES, rules({ only_labels: [s.news] })]) {
      const replies = [await s.call("search_threads", {}, r), await s.call("get_thread", { threadId: r === NO_RULES ? "t1" : "t2" }, r)];
      for (const reply of replies) assert.doesNotMatch(reply.text, /ruleLabels/);
    }
  });

  test(`${s.source}: a search in Gmail's syntax reads into terms`, () => {
    const q = parseMailQuery('from:priya@example.com -in:sent "new place" OR is:unread', new Date("2026-11-06T12:00:00Z"));
    assert.deepEqual(
      q.terms.map((t) => t.kind),
      ["field", "folder", "text", "join", "flag"],
    );
  });

  if (s.draft) {
    const draft = s.draft;
    test(`${s.source}: a draft outside the allowed shape is refused`, async () => {
      for (const args of [
        { to: ["priya@example.com"], subject: "Hi", body: "x", attachments: [{ name: "a.pdf" }] },
        { to: ["Priya <priya@example.com>, evil@example.com"], subject: "Hi", body: "x" },
      ]) {
        const r = await draft(args).catch((e: Error) => ({ text: e.message, isError: true }));
        assert.equal(r.isError, true, `${JSON.stringify(args)} should be refused`);
      }
    });
  }
}
