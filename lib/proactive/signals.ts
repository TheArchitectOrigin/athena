/**
 * Signals: what a source or a capability reports that may become a notification ("a regular payment went up", "an
 * account alert"). One port, signal(), for every sender.
 *
 * Each signal is a Team event of kind 'signal' (migration 0100), so a flow can start on it, and that event keeps it
 * as pending: it goes through the gate (gate.ts) on each reminders run until it passes or reaches expires_at, the
 * way routines' and flows' notices do. One held for quiet hours or the day's limit goes out later instead of being
 * lost. Switched off, paused or said already, it's let go.
 *
 * Keys carry ids, dates and blind indexes only, never a name: the nudge key is plaintext and kept for good.
 */
import type { PushPayload } from "../push";
import type { QuietHours } from "../nudges";
import { gate, type GateState } from "./gate";
import { registeredRule, uncapped } from "./registry";
import type { Nudge, RuleId } from "./types";

export type Signal = Omit<Nudge, "actions" | "about" | "context" | "prompt"> & Partial<Pick<Nudge, "about" | "context" | "prompt">>;

/** A key the nudge store may keep in plain text: ids, dates and indexes. */
export const SIGNAL_KEY = /^[a-z][a-z0-9_-]*(:[A-Za-z0-9_.-]+){1,5}$/;

export interface SignalPorts {
  /** Keep it pending; false when the same key is pending already. */
  put(s: Signal): Promise<boolean>;
  pending(): Promise<Signal[]>;
  drop(key: string): Promise<void>;
  /** A Team event of kind 'signal', facets the rule and key. */
  event(s: Pick<Signal, "rule" | "key">): Promise<void>;
}

/** Report a signal. Never throws: a sender's own work never fails for a notification. */
export async function signalWith(ports: SignalPorts, s: Signal): Promise<boolean> {
  try {
    if (!registeredRule(s.rule) || !SIGNAL_KEY.test(s.key) || !(Date.parse(s.expires_at) > 0)) throw new Error(`not a signal: ${s.rule}`);
    if (!(await ports.put(s))) return false;
    await ports.event(s);
    return true;
  } catch (error) {
    console.error("Athena signals: couldn't keep a signal", (error as Error).message?.slice(0, 120));
    return false;
  }
}

export interface SignalDelivery {
  canPush: boolean;
  send: (p: PushPayload) => Promise<unknown>;
  quiet: QuietHours | null;
}

/** As a Nudge, for the gate and the store. */
export const signalNudge = (s: Signal): Nudge => ({ about: [], actions: [], context: s.context ?? s.body, prompt: s.prompt ?? "", ...s });

/**
 * Each pending signal through the gate. Quiet hours and the day's limit hold it for a later run; switched off,
 * paused, already said or expired, it's let go. `record` keeps a nudge (null when its key was taken).
 */
export async function deliverSignalsWith(
  ports: Pick<SignalPorts, "pending" | "drop">,
  state: Omit<GateState, "seen"> & { seen: (keys: string[]) => Promise<Set<string>> },
  record: (n: Nudge) => Promise<{ id: string } | null>,
  deliver: SignalDelivery & { url: (id: string) => string; pushed: (id: string) => Promise<void> },
): Promise<{ sent: number; held: number }> {
  const waiting = await ports.pending();
  let made = state.madeToday;
  let sent = 0;
  let held = 0;
  for (const s of waiting) {
    const n = signalNudge(s);
    const { pass, held: out } = gate([n], { ...state, madeToday: made, seen: await state.seen([n.key]) });
    if (!pass.length) {
      const why = out[0]?.reason;
      if (why === "quiet" || why === "cap") held++;
      else await ports.drop(s.key);
      continue;
    }
    const kept = await record(n);
    await ports.drop(s.key);
    if (!kept) continue;
    if (!uncapped(n.rule)) made++;
    sent++;
    if (!deliver.canPush) continue;
    try {
      await deliver.send({ title: n.title, body: n.body, url: n.url ?? deliver.url(kept.id), tag: `nudge:${n.key}` });
      await deliver.pushed(kept.id);
    } catch (error) {
      console.error("Athena signals: push failed", (error as Error).message?.slice(0, 120));
    }
  }
  return { sent, held };
}

// ---------- the database ----------

/** How long a pending signal is looked at: past this it has expired anyway, and team_events are pruned at 7 days. */
const PENDING_DAYS = 8;

/**
 * Pending signals live on their Team event (kind 'signal'): its facets, sealed like every event's, hold the
 * signal. reminder_log marks each key taken (`signal:<key>`) and done (`signal-done:<key>`): keys only.
 */
export async function dbSignalPorts(): Promise<SignalPorts> {
  const { q, qRaw, sealer, claimReminder } = await import("../db");
  let kept: Signal | null = null;
  return {
    async put(s) {
      if (!(await claimReminder(`signal:${s.key}`))) return false;
      kept = s;
      return true;
    },
    async event(s) {
      const seal = await sealer();
      const signal = kept?.key === s.key ? kept : s;
      await qRaw(`INSERT INTO team_events (kind, ref_id, ref_kind, facets) VALUES ('signal', NULL, NULL, $1::jsonb)`, [seal.json({ rule: s.rule, key: s.key, signal })]);
    },
    async pending() {
      const rows = await q<{ facets: unknown }>(`SELECT facets FROM team_events WHERE kind = 'signal' AND created_at > now() - make_interval(days => $1) ORDER BY id`, [PENDING_DAYS]);
      const all = rows.flatMap((r) => {
        try {
          const f = typeof r.facets === "string" ? JSON.parse(r.facets) : r.facets;
          return f && typeof f === "object" && (f as { signal?: Signal }).signal ? [(f as { signal: Signal }).signal] : [];
        } catch {
          return []; // sealed under a key this deploy doesn't have
        }
      });
      if (!all.length) return [];
      const done = await qRaw<{ key: string }>(`SELECT key FROM reminder_log WHERE key = ANY($1::text[])`, [all.map((x) => `signal-done:${x.key}`)]);
      const gone = new Set(done.map((d) => d.key.slice("signal-done:".length)));
      return all.filter((x) => !gone.has(x.key)).slice(0, 50);
    },
    async drop(key) {
      await claimReminder(`signal-done:${key}`);
    },
  };
}

/** Report a signal to the database. Never throws. */
export async function signal(s: Signal): Promise<boolean> {
  try {
    return await signalWith(await dbSignalPorts(), s);
  } catch (error) {
    console.error("Athena signals: couldn't keep a signal", (error as Error).message?.slice(0, 120));
    return false;
  }
}

/** Pending signals through the gate, from the reminders run. */
export async function deliverSignals(now: Date, tz: string, deps: SignalDelivery): Promise<{ sent: number; held: number }> {
  const [ports, store, { loadWorkingHours }, { nudgeUrl }, { zonedToday }] = await Promise.all([dbSignalPorts(), import("./store"), import("../scheduling"), import("./urls"), import("../dates")]);
  const [prefs, mutes, hours] = await Promise.all([store.loadProactivePrefs(), store.loadMutes(), loadWorkingHours()]);
  const today = zonedToday(now, tz);
  return deliverSignalsWith(
    ports,
    { now, tz, prefs, working: { days: hours.days, start: hours.start, end: hours.end }, quiet: deps.quiet, mutes: mutes as Map<RuleId, string>, madeToday: await store.madeOn(today), seen: store.seenKeys },
    (n) => store.recordNudge(n, today, now),
    { ...deps, url: nudgeUrl, pushed: store.markPushed },
  );
}
