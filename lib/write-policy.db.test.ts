// Real path: Off, Ask me first and Allow for each write an account has (lib/write-policy.ts), against Postgres with
// every migration applied. Drafts, invite answers, new and moved events and Notion pages, each through Ask's own
// tools (lib/assistant.ts Session) under all three settings, and a flow's draft step under all three (the same code
// its Go runs: runAssistantTool, then draftChanges). The model, the mail account, the calendar and Notion are fakes.
// Run: ATHENA_TEST_DB_URL=postgres://… npx tsx --test lib/write-policy.db.test.ts
// Skipped without ATHENA_TEST_DB_URL.
import { test } from "node:test";
import assert from "node:assert/strict";

const url = process.env.ATHENA_TEST_DB_URL;
if (url) {
  process.env.NETLIFY_DB_URL = url;
  process.env.CONNECTOR_ENCRYPTION_KEY ??= "11".repeat(32);
  process.env.ATHENA_DATA_KEY ??= "22".repeat(32);
}

test("Off, Ask me first and Allow: drafts, invites, events and Notion pages, in Ask and a flow", { skip: !url && "set ATHENA_TEST_DB_URL" }, async () => {
  const { q, getEvent, upsertEvent, upsertPerson, createNote } = await import("./db");
  const { createConnector, setConnectorStatus, updateConnector } = await import("./connectors");
  const { presetFor, MOVE_MARKER } = await import("./connector-presets");
  const { draftScopeOf } = await import("./capabilities/mail");
  const { rsvpScopeOf } = await import("./capabilities/calendar");
  const { draftsAllowed, setWritePolicy, writePolicy } = await import("./write-policy");
  const { Session, runAssistantTool, applyUndo } = await import("./assistant");
  const { draftChanges } = await import("./flow-effects");
  const { setDocumentSources } = await import("./documents");
  const tz = "Europe/London";
  const now = new Date();

  await q(`DELETE FROM connectors WHERE provider IN ('gmail', 'google-calendar', 'notion')`);
  await q(`DELETE FROM settings WHERE key = 'timezone'`);
  await q(`INSERT INTO settings (key, value) VALUES ('timezone', '"Europe/London"'::jsonb)`);

  // ---------- the fakes ----------
  // The model: always writes the same email.
  const client = { messages: { create: async () => ({ content: [{ type: "tool_use", id: "w", name: "write_email", input: { subject: "Lunch on Thursday", body: "Hi Rowan,\n\nAre you free for lunch on Thursday?\n\nThanks" } }], stop_reason: "tool_use", usage: { input_tokens: 1, output_tokens: 1 } }) } } as never;
  const saved: Array<{ connectorId: string; to: string[]; subject: string }> = [];
  const mail = {
    async createDraft(connectorId: string, d: { to: string[]; subject: string }) {
      saved.push({ connectorId, to: d.to, subject: d.subject });
      return { id: `draft-${saved.length}`, url: null };
    },
  } as never;
  const answered: string[] = [];
  const calendar = { respond: async (_c: string, invite: { answer: string }) => void answered.push(invite.answer) } as never;
  const moves: string[] = [];
  const creates: string[] = [];
  const removed: string[] = [];
  const scheduling = {
    events: async () => [],
    freeBusy: async () => [],
    calendars: async () => [{ id: "primary", name: "Work", primary: true }],
    async move(_a: string, r: { start: string; end?: string }) {
      moves.push(r.start);
      return { before: { start: r.start, end: r.start }, after: { start: r.start, end: r.end ?? r.start }, guests: 0, summary: "Design review" };
    },
    async create(_a: string, r: { summary: string; calendarId: string }) {
      creates.push(r.summary);
      return { id: `made-${creates.length}`, calendarId: r.calendarId, link: "https://calendar.example.com/e", guests: 0 };
    },
    removeCreated: async (_a: string, r: { eventId: string }) => void removed.push(r.eventId),
  } as never;
  const pages: string[] = [];
  const trashed: string[] = [];
  setDocumentSources({
    notion: {
      async create(_ctx, input) {
        pages.push(input.title);
        const id = `page${pages.length}`.padEnd(32, "0");
        return { id, url: `https://www.notion.so/${id}` };
      },
      async replace() {},
      async undo(_ctx, input) {
        trashed.push(input.id);
        return {};
      },
      parentId: (v) => v,
    },
  });

  // A Session as Ask's loop makes one; `careful` is the guard saying a change would have to wait.
  const ask = (opts: { careful?: boolean } = {}) => {
    const s = new Session(now, tz, { client, gmail: mail, calendar, scheduling, capture: false });
    if (opts.careful) s.skipCard = () => false;
    return s;
  };

  try {
    // ---------- the accounts ----------
    const gp = presetFor("gmail");
    const gmail = await createConnector({ name: "Gmail", provider: "gmail", account_label: "personal", url: gp.url, auth_type: "oauth", scope: gp.scope, secrets: {} } as never);
    await setConnectorStatus(gmail.id, "connected");
    const cp = presetFor("google-calendar");
    const cal = await createConnector({ name: "Google Calendar", provider: "google-calendar", account_label: "work", url: cp.url, auth_type: "oauth", scope: cp.scope, secrets: {} } as never);
    await setConnectorStatus(cal.id, "connected");
    const notion = await createConnector({ name: "Notion", provider: "notion", account_label: "", url: "https://mcp.notion.com/mcp", auth_type: "oauth", secrets: {} } as never);
    await setConnectorStatus(notion.id, "connected");

    // ---------- the setting ----------
    assert.equal(await writePolicy(gmail.id, "mail.drafts"), "off", "the switch off is Off");
    await updateConnector(gmail.id, { scope: `${gp.scope} ${draftScopeOf("gmail")}` });
    assert.equal(await writePolicy(gmail.id, "mail.drafts"), "ask", "a switch already on reads as Ask me first");
    await assert.rejects(setWritePolicy(gmail.id, "mail.drafts", "sometimes"), /off, ask or allow/);
    await assert.rejects(setWritePolicy(gmail.id, "calendar.rsvp", "allow"), /can't make that kind/);
    await assert.rejects(setWritePolicy(gmail.id, "mail.send", "allow"), /capability/);
    assert.deepEqual(await setWritePolicy(gmail.id, "mail.drafts", "allow"), { "mail.drafts": "allow" });
    assert.equal(await writePolicy(gmail.id, "mail.drafts"), "allow");
    await updateConnector(gmail.id, { scope: gp.scope });
    assert.equal(await writePolicy(gmail.id, "mail.drafts"), "off", "Allow stored, the switch off: still Off");

    // ---------- drafts ----------
    const rowan = await upsertPerson({ name: "Rowan Thorne", email: "rowan@example.com" } as never);
    const draftIt = async (s = ask()) => {
      const result = await s.run("draft_email", { person_id: rowan.id, about: "lunch on Thursday" });
      return { result, changes: [...s.changes], confirm: [...s.confirm] };
    };
    // Off: no account to save to; the draft waits in the reply, nothing saved.
    let d = await draftIt();
    assert.equal(d.confirm.length, 0);
    assert.match(d.changes[0].detail, /ready to send/);
    assert.equal(saved.length, 0);
    // Ask me first: the card, nothing saved.
    await updateConnector(gmail.id, { scope: `${gp.scope} ${draftScopeOf("gmail")}` });
    await setWritePolicy(gmail.id, "mail.drafts", "ask");
    d = await draftIt();
    assert.equal(d.confirm[0]?.kind, "draft");
    assert.equal(saved.length, 0, "Ask me first: nothing reaches Drafts from the model's turn");
    // Allow: saved to Drafts at once, with a receipt, never sent.
    await setWritePolicy(gmail.id, "mail.drafts", "allow");
    d = await draftIt();
    assert.equal(d.confirm.length, 0, "no card");
    assert.deepEqual(saved, [{ connectorId: gmail.id, to: ["rowan@example.com"], subject: "Lunch on Thursday" }]);
    assert.equal(d.changes[0].detail, "Email to Rowan · saved to Gmail Drafts");
    assert.equal(d.changes[0].undo, null, "a draft in Gmail has no Undo");
    // Allow, but the guard would hold the change (it read someone else's words): the card shows.
    d = await draftIt(ask({ careful: true }));
    assert.equal(d.confirm[0]?.kind, "draft");
    assert.equal(saved.length, 1);

    // A flow's draft step, under each setting: its Go is runAssistantTool, then draftChanges.
    const flowDraft = async () => draftChanges(await runAssistantTool("draft_email", { person_id: rowan.id, about: "lunch on Thursday" }, { gmail: mail, now, tz, client }), () => crypto.randomUUID());
    saved.length = 0;
    let flow = await flowDraft();
    assert.equal(flow[0].detail, "Email to Rowan · saved to Gmail Drafts", "Allow: the flow's Go saves it");
    assert.equal(await draftsAllowed(), true, "Allow on the only drafts account: the flow's step saves without waiting for Go");
    assert.equal(saved.length, 1);
    await setWritePolicy(gmail.id, "mail.drafts", "ask");
    flow = await flowDraft();
    assert.equal(flow[0].detail, "Email to Rowan · ready to check, then save to Gmail Drafts", "Ask me first: kept to read and save");
    assert.equal(await draftsAllowed(), false, "Ask me first: the step waits for Go");
    assert.equal(saved.length, 1);
    await setWritePolicy(gmail.id, "mail.drafts", "off");
    assert.equal(await writePolicy(gmail.id, "mail.drafts"), "off", "Off stored narrows a switch that's still on");
    await updateConnector(gmail.id, { scope: gp.scope });
    await assert.rejects(flowDraft(), /“Let Athena save drafts” is Off/, "Off: the flow's step stops with a clear line");
    assert.equal(saved.length, 1);

    // ---------- invites ----------
    const invite = await upsertEvent({ title: "Design review", kind: "appointment", recurrence: "none", starts_at: new Date(now.getTime() + 2 * 86_400_000).toISOString(), tz } as never);
    await q(`UPDATE events SET calendar_connector_id = $2, calendar_id = 'primary', calendar_event_id = 'ev_wp_review' WHERE id = $1`, [invite.id, cal.id]);
    const answer = async (a: string, s = ask()) => ({ result: await s.run("answer_invite", { event_id: invite.id, answer: a }), s });
    // Off: the card says it stays in Athena; nothing answered.
    let r = await answer("declined");
    assert.equal(r.s.confirm[0]?.kind, "rsvp");
    assert.equal((r.s.confirm[0] as { sends_to: string | null }).sends_to, null);
    assert.equal(answered.length, 0);
    // Ask me first: the card says where it goes; still nothing answered.
    await updateConnector(cal.id, { scope: `${cp.scope} ${rsvpScopeOf("google-calendar")}` });
    r = await answer("declined");
    assert.equal((r.s.confirm[0] as { sends_to: string | null }).sends_to, "Google Calendar");
    assert.equal(answered.length, 0);
    assert.equal((await getEvent(invite.id))!.rsvp, "none");
    // Allow: answered and sent now; Undo puts the old answer back.
    await setWritePolicy(cal.id, "calendar.rsvp", "allow");
    r = await answer("declined");
    assert.equal(r.s.confirm.length, 0);
    assert.deepEqual(answered, ["declined"]);
    assert.equal(r.s.changes[0].detail, "Declined · sent to Google Calendar");
    assert.equal((await getEvent(invite.id))!.rsvp, "declined");
    await applyUndo(r.s.changes[0].undo, { calendar });
    assert.equal((await getEvent(invite.id))!.rsvp, "none", "Undo puts it back");
    r = await answer("going", ask({ careful: true }));
    assert.equal(r.s.confirm[0]?.kind, "rsvp", "held by the guard: the card");

    // ---------- events: moving and adding ----------
    const later = new Date(now.getTime() + 3 * 86_400_000);
    const at = `${later.toISOString().slice(0, 10)}T14:00`;
    const move = async (s = ask()) => (await s.run("move_event", { event_id: invite.id, start: at }), s);
    const add = async (s = ask()) => (await s.run("create_event", { title: "Planning", start: at, minutes: 30 }), s);
    // Off: moving is refused by its own check on Move (the card is what it was); adding has no calendar to go to.
    let m = await move();
    assert.equal(m.scheduling?.kind, "move");
    assert.equal(moves.length, 0);
    let c = await add();
    assert.equal(c.scheduling, undefined);
    assert.equal(creates.length, 0);
    // Ask me first: both cards, nothing changed.
    await updateConnector(cal.id, { scope: `${cp.scope} ${rsvpScopeOf("google-calendar")} ${MOVE_MARKER}` });
    m = await move();
    c = await add();
    assert.equal(m.scheduling?.kind, "move");
    assert.equal(c.scheduling?.kind, "create");
    assert.deepEqual([moves.length, creates.length], [0, 0]);
    // Allow: moved and added now, each with Undo.
    await setWritePolicy(cal.id, "calendar.write", "allow");
    m = await move();
    assert.equal(m.scheduling, undefined, "no card");
    assert.equal(moves.length, 1);
    assert.match(m.changes[0].detail, /^Moved to \w{3} \d+ \w{3}, 14:00 · Google Calendar$/);
    assert.equal((m.changes[0].undo as { op: string }).op, "move_event");
    c = await add();
    assert.equal(c.scheduling, undefined);
    assert.deepEqual(creates, ["Planning"]);
    await applyUndo(c.changes[0].undo, { scheduling });
    assert.deepEqual(removed, ["made-1"], "Undo removes only the event Athena added");
    c = await add(ask({ careful: true }));
    assert.equal(c.scheduling?.kind, "create", "held by the guard: the card");

    // ---------- Notion pages ----------
    const note = await createNote({ title: "Trip plan", body: "Lisbon, three days.", type: "note", source: "manual", tags: [] } as never);
    const send = async (s = ask()) => (await s.run("send_note", { note_id: note.id, to: "notion" }), s);
    // Off: no parent page, no Notion account to send to.
    await assert.rejects(send(), /Set “Let Athena create pages” to Ask me first or Allow for Notion/);
    // Ask me first: a parent picked, the card.
    await q(`UPDATE connectors SET write_parent_id = 'parent00000000000000000000000000' WHERE id = $1`, [notion.id]);
    assert.equal(await writePolicy(notion.id, "documents"), "ask");
    let n = await send();
    assert.equal(n.confirm[0]?.kind, "send_note");
    assert.equal(pages.length, 0);
    // Allow: the page is made now; Undo moves it out of the way.
    await setWritePolicy(notion.id, "documents", "allow");
    n = await send();
    assert.equal(n.confirm.length, 0);
    assert.deepEqual(pages, ["Trip plan"]);
    assert.equal(n.changes[0].detail, "New page in Notion");
    await applyUndo(n.changes[0].undo);
    assert.equal(trashed.length, 1);
    n = await send(ask({ careful: true }));
    assert.equal(n.confirm[0]?.kind, "send_note", "held by the guard: the card");
    // Off again, with Allow stored: refused as before.
    await q(`UPDATE connectors SET write_parent_id = NULL WHERE id = $1`, [notion.id]);
    await assert.rejects(send(), /Set “Let Athena create pages” to Ask me first or Allow for Notion/);
    assert.equal(pages.length, 1);
  } finally {
    setDocumentSources(null);
    // Leave nothing behind for the next file: its accounts, the event (and anything on it), the note and the person.
    await q(`DELETE FROM events WHERE calendar_connector_id IN (SELECT id FROM connectors WHERE provider IN ('gmail', 'google-calendar', 'notion')) OR calendar_event_id = 'ev_wp_review'`);
    await q(`DELETE FROM connectors WHERE provider IN ('gmail', 'google-calendar', 'notion')`);
    await q(`DELETE FROM notes WHERE title = 'Trip plan' AND source = 'manual'`).catch(() => undefined);
    await q(`DELETE FROM people WHERE email = 'rowan@example.com'`).catch(() => undefined);
  }
});
