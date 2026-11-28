/**
 * A new note, as an event flows and Team assistants can start on ("A note is added", lib/team-triggers.ts).
 * Every way a note is made calls this: the app and the API, a Shortcut, an agent over MCP, Ask, a briefing, a
 * collection, a made document and an assignment. So a flow waiting for notes from meetings, or for any note,
 * hears about each one.
 *
 * `by` says who made it: "you" (the app, the API, a Shortcut), "agent" (MCP: imported flows and assistants don't
 * start on these) or "athena" (Ask, briefings, collections). A note trigger with no "where it came from" is the
 * older "You tag a note", which only a tagged note you or an agent made sets off.
 */

import { emitTeamEvent } from "./team-events";
import { startTeamEvent } from "./team-triggers";

export type NoteBy = "you" | "agent" | "athena";

interface NewNote {
  id: string;
  title: string;
  tags?: string[] | null;
  type?: string | null;
  source?: string | null;
}

/**
 * Say a note was made. `now` (the default) starts what's waiting for it at once; a collection, which makes many
 * notes in one run, leaves them to the next pass. Never throws: a note is made whether or not anything starts.
 */
export async function noteAdded(note: NewNote, by: NoteBy, opts: { now?: boolean; origin?: string } = {}): Promise<void> {
  const facets = { title: note.title, tags: note.tags ?? [], kind: note.type ?? "note", from: note.source ?? "", by };
  try {
    if (opts.now === false) await emitTeamEvent("note", note.id, "note", facets);
    else await startTeamEvent("note", note.id, "note", facets, opts.origin ? { origin: opts.origin } : {});
  } catch (error) {
    console.error("Athena: couldn't say a note was added", (error as Error)?.message?.slice(0, 120));
  }
}
