// Fastmail against the mail contract kit, on a stand-in JMAP server serving the kit's made-up mailbox.
import { mailContract, MAILBOX, type KitMessage } from "../../lib/capabilities/mail.test-kit";
import { openFastmail } from "../../netlify/lib/connectors/fastmail-direct";
import { guardMail } from "../../netlify/lib/connectors/mail-guard";
import type { Connector } from "../../lib/connectors";
import type { MailRules } from "../../lib/mail-rules";

const BOXES = [
  { id: "mb-in", name: "Inbox", role: "inbox" },
  { id: "mb-sent", name: "Sent", role: "sent" },
  { id: "mb-drafts", name: "Drafts", role: "drafts" },
  { id: "mb-trash", name: "Trash", role: "trash" },
  { id: "mb-news", name: "News", role: null },
  { id: "mb-archive", name: "Archive", role: "archive" },
];
const BOX: Record<KitMessage["folder"], string> = { inbox: "mb-in", news: "mb-news", archive: "mb-archive" };
const asJmap = (m: KitMessage) => ({
  id: m.id,
  threadId: m.threadId,
  mailboxIds: { [BOX[m.folder]]: true },
  keywords: { $seen: true },
  from: [{ name: m.fromName, email: m.from }],
  to: [{ email: m.to }],
  subject: m.subject,
  receivedAt: m.date,
  preview: m.body,
  textBody: [{ partId: "1", type: "text/plain" }],
  bodyValues: { "1": { value: m.body } },
});

type Call = [string, Record<string, any>, string];
const fetchImpl = (async (_url: string, init: RequestInit) => {
  if (init.method === "GET") return new Response(JSON.stringify({ apiUrl: "https://api.fastmail.com/jmap/api/", username: "owner@example.com", primaryAccounts: { "urn:ietf:params:jmap:mail": "acc1" } }));
  const body = JSON.parse(String(init.body)) as { methodCalls: Call[] };
  const done = new Map<string, Record<string, any>>();
  const ref = (r: { resultOf: string; path: string }): string[] => {
    const from = done.get(r.resultOf)!;
    if (r.path === "/ids") return from.ids;
    return (from.list as Array<Record<string, any>>).flatMap((x) => x[r.path.split("/")[3]]);
  };
  const methodResponses = body.methodCalls.map(([name, args, id]) => {
    const ids: string[] = args["#ids"] ? ref(args["#ids"]) : (args.ids ?? []);
    let result: Record<string, any>;
    if (name === "Mailbox/get") result = { list: BOXES };
    else if (name === "Email/query") result = { ids: MAILBOX.map((m) => m.id).slice(args.position ?? 0, (args.position ?? 0) + args.limit), total: MAILBOX.length };
    else if (name === "Thread/get") result = { list: [...new Set(ids)].map((t) => ({ id: t, emailIds: MAILBOX.filter((m) => m.threadId === t).map((m) => m.id) })) };
    else if (name === "Email/get") result = { list: MAILBOX.filter((m) => ids.includes(m.id)).map(asJmap) };
    else if (name === "Email/set") result = { created: { draft: { id: "m9", threadId: "t9" } } };
    else result = { type: "unknownMethod" };
    done.set(id, result);
    return [result.type ? "error" : name, result, id];
  });
  return new Response(JSON.stringify({ methodResponses }));
}) as unknown as typeof fetch;

const open = (rules: MailRules | null, scope = "") =>
  openFastmail({ id: "c1", name: "Fastmail", provider: "fastmail", auth_type: "token", scope, mail_rules: rules } as unknown as Connector, { token: "fmu1-made-up" }, { fetch: fetchImpl, now: () => new Date("2026-11-06T12:00:00Z") });

mailContract({
  source: "fastmail",
  news: { id: "mb-news", name: "News" },
  async call(name, args, rules) {
    const a = await open(rules);
    return guardMail(a.mail!.guard!, name, args, (n, x) => a.call(n, x));
  },
  draft: async (args) => (await open(null, "drafts")).call("create_draft", args),
});
