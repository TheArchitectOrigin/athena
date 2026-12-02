// For the hourly check's tests (activity-recent.test.ts, sources/<id>/recent.test.ts): an account faked at its own
// tools, and a source's streams read over it.
import type { EntryInput } from "../../../lib/days";
import type { RecentRead, RecentStream, StreamContext } from "./media-sync";

export type Row = Record<string, unknown>;
export const TZ = "Europe/London";
export const NOW = Date.parse("2026-11-12T15:00:00Z");
export const ctx = (state: Record<string, unknown> = {}, allowed: string[] = []): StreamContext => ({ tz: TZ, now: NOW, state, allowed: new Set(allowed) });

/** An account answering each tool from `answer`, recording every call. */
export function fake(answer: (name: string, args: Row) => Row) {
  const calls: Array<{ name: string; args: Row }> = [];
  return {
    calls,
    async call(name: string, args: Row) {
      calls.push({ name, args });
      return { text: JSON.stringify(answer(name, args)), isError: false };
    },
  };
}

export type Read = RecentRead & { entries: Array<{ date: string; entry: EntryInput & Row }> };
/** A source's streams over the stand-in account, each read typed loosely for the checks below. */
export const all = (s: { streams(a: never): RecentStream[] }, account: unknown) => s.streams(account as never).map((x) => ({ id: x.id, read: (since: number, c: StreamContext) => x.read(since, c) as Promise<Read> }));
export const titles = (r: { entries: Array<{ entry: { title: string } }> }) => r.entries.map((e) => e.entry.title);
