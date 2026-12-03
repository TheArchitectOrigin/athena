/**
 * The events Athena added to a calendar (migration 0048). Undo deletes an
 * event only when it's here and not undone yet: the adapters ask `ledger.has`
 * before they send any DELETE, so nothing else in a calendar can be deleted.
 * Ids only: the title, time and guests stay in the calendar.
 */
import { q } from "./db";
import { provenanceValues, type Provenance } from "./provenance";

export interface CalendarCreate {
  id: string;
  connector_id: string;
  calendar_id: string;
  event_id: string;
  url: string;
  created_at: string;
  undone_at: string | null;
}

const COLS = "id, connector_id, calendar_id, event_id, url, created_at, undone_at";

/**
 * provenance: how the create was asked for (lib/provenance.ts). connector_id is always the calendar's account; the
 * provenance gives source_id and via.
 */
export async function recordCreate(row: {
  connector_id: string;
  calendar_id: string;
  event_id: string;
  url: string;
  provenance?: Provenance | null;
}): Promise<CalendarCreate> {
  const [sourceId, , via] = provenanceValues(row.provenance);
  const [r] = await q<CalendarCreate>(
    `INSERT INTO calendar_creates (connector_id, calendar_id, event_id, url, source_id, via) VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (connector_id, calendar_id, event_id) DO UPDATE SET url = EXCLUDED.url, undone_at = NULL,
       source_id = COALESCE(calendar_creates.source_id, EXCLUDED.source_id), via = COALESCE(calendar_creates.via, EXCLUDED.via)
     RETURNING ${COLS}`,
    [row.connector_id, row.calendar_id, row.event_id, row.url.slice(0, 2000), sourceId, via],
  );
  return r;
}

export async function getCreate(id: string): Promise<CalendarCreate | null> {
  const [r] = await q<CalendarCreate>(`SELECT ${COLS} FROM calendar_creates WHERE id = $1`, [id]);
  return r ?? null;
}

export async function markUndone(id: string): Promise<void> {
  await q(`UPDATE calendar_creates SET undone_at = now() WHERE id = $1`, [id]);
}

/**
 * What the adapters ask before a delete. Tests swap `has` for their own; the
 * real one reads calendar_creates.
 */
export const ledger = {
  async has(connectorId: string, calendarId: string, eventId: string): Promise<boolean> {
    const rows = await q<{ id: string }>(`SELECT id FROM calendar_creates WHERE connector_id = $1 AND calendar_id = $2 AND event_id = $3 AND undone_at IS NULL`, [connectorId, calendarId, eventId]);
    return rows.length > 0;
  },
};
