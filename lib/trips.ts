/**
 * Trips and purchases (migration 0015), from booking and order emails.
 *
 * A trip groups its bookings (flights, trains, hotel stays, car hire, event
 * tickets) by where it's to and when. A booking is saved again when an email
 * changes it — a new time, a cancellation — and that updates it in place:
 * bookings are matched by their reference (and which part of the booking they
 * are, for a reference covering an outbound and a return). A purchase is an
 * order and where its delivery has got to, with a short timeline; later
 * emails for the same order move it along, matched by order number, any of
 * its parcels' tracking numbers, or the shop and what's in it
 * (lib/purchase-match.ts).
 *
 * Same rules as lib/db.ts and lib/memory.ts: the SQL lives here, text is
 * sealed on write and opened by q(), archived rows are hidden from every read
 * except the Archived page (archive and delete-forever are in lib/db.ts), and
 * nothing here deletes, except a purchase Athena started from a carrier's
 * email that turns out to be a parcel of an order it has (foldInto).
 * References, order and tracking numbers are encrypted,
 * so they're found by blind index and compared here after decrypting.
 *
 * Never a price, total or card detail: purchases have no column for one
 * (finance is its own tier, docs: security/encryption).
 */
import { AthenaInputError, getOwnerTimeZone, lookupIndexes, q, refreshTripDates, sealer, type Sealer } from "./db";
import { provenanceValues, type Provenance } from "./provenance";
import { addDays, daysBetween, isValidDate, isValidTimeZone, zonedParts, zonedToInstant, zonedToday } from "./dates";
import { MATCH_DAYS, matchPurchase, mergeItems, sameParcel, strayParcel, type MatchCandidate, type MatchEmail } from "./purchase-match";
import {
  BOOKING_KINDS,
  BOOKING_STATUSES,
  PURCHASE_STATUSES,
  SETTLED_STATUSES,
  TRANSPORT,
  normaliseReference,
  placeKey,
  type BookingKind,
  type BookingStatus,
  type PurchaseStatus,
} from "./trip-text";
import { provenanceIn } from "./provenance-scope";

export type { BookingKind, BookingStatus, PurchaseStatus } from "./trip-text";

// ---------- shapes ----------

export interface Booking {
  id: string;
  trip_id: string;
  kind: BookingKind;
  status: BookingStatus;
  title: string;
  provider: string;
  reference: string;
  /** Which part of a booking with several ("outbound", "return"); "" when there's one. */
  segment: string;
  /** Local day it starts, in `start_tz`. */
  start_date: string;
  /** UTC instant, when the time is known. */
  starts_at: string | null;
  start_tz: string;
  start_place: string;
  start_city: string;
  end_date: string | null;
  ends_at: string | null;
  end_tz: string;
  end_place: string;
  end_city: string;
  seat: string;
  details: string;
  email_link: string;
  /** The start before the last change, for "moved from 07:10". */
  previous_starts_at: string | null;
  /** When an email cancelled it, and the link to that email (the owner may have added the booking). */
  cancelled_at: string | null;
  cancel_email_link: string;
  /** Fields the owner changed by hand (BookingFields names): later emails leave them alone. */
  owner_edited: string[];
  source: string | null;
  source_ref: string | null;
  confidence: number | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Trip {
  id: string;
  /** Where it's to: "Lisbon". */
  title: string;
  starts_on: string | null;
  ends_on: string | null;
  notes: string;
  source: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  /** Live bookings, in the order they happen. */
  bookings: Booking[];
}

export interface PurchaseUpdate {
  id: string;
  status: PurchaseStatus;
  at: string;
  detail: string;
  email_link: string;
}

export interface Purchase {
  id: string;
  retailer: string;
  items: string[];
  order_number: string;
  ordered_on: string | null;
  status: PurchaseStatus;
  status_at: string;
  expected_on: string | null;
  delivered_at: string | null;
  carrier: string;
  tracking_number: string;
  tracking_url: string;
  email_link: string;
  /** Fields the owner changed by hand (PurchaseFields names): later emails leave them alone. */
  owner_edited: string[];
  source: string | null;
  source_ref: string | null;
  confidence: number | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  /** Oldest first. */
  updates: PurchaseUpdate[];
}

/** `source` on what the owner added by hand (the form, or Ask). */
export const MANUAL = "manual";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Timestamps come back from the driver as Date objects; the API and the wording want ISO strings. */
const iso = (v: unknown): string | null => (v == null ? null : v instanceof Date ? v.toISOString() : String(v));

function oneOf<T extends string>(value: string | undefined, allowed: readonly T[], label: string): T | undefined {
  if (value === undefined) return undefined;
  if (!(allowed as readonly string[]).includes(value)) throw new AthenaInputError(`Invalid ${label} '${value}': must be one of ${allowed.join(", ")}`);
  return value as T;
}

function confidence(raw: number | null | undefined): number | null {
  if (raw === undefined || raw === null) return null;
  if (!Number.isFinite(raw) || raw < 0 || raw > 1) throw new AthenaInputError("confidence must be between 0 and 1");
  return raw;
}

const clean = (s: string | null | undefined) => (s ?? "").trim().replace(/\s+/g, " ");

function localDate(raw: string | null | undefined, label: string): string | null | undefined {
  if (raw === undefined || raw === null) return raw;
  const s = raw.trim();
  if (!s) return null;
  if (!isValidDate(s)) throw new AthenaInputError(`Invalid ${label} '${raw}': use YYYY-MM-DD`);
  return s;
}

/**
 * A local time at a place: "2026-03-12T07:10" (read in `tz`), "2026-03-12"
 * (just the day), or an ISO instant with Z or an offset.
 */
export function parseLocal(raw: string, tz: string, label: string): { date: string; at: Date | null } {
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    if (!isValidDate(s)) throw new AthenaInputError(`Invalid ${label} '${raw}'`);
    return { date: s, at: null };
  }
  const local = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(s);
  if (local) {
    if (!isValidDate(local[1]) || Number(local[2]) > 23 || Number(local[3]) > 59) throw new AthenaInputError(`Invalid ${label} '${raw}'`);
    return { date: local[1], at: zonedToInstant(local[1], `${local[2]}:${local[3]}`, tz) };
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/i.test(s)) {
    const at = new Date(s);
    if (!Number.isNaN(at.getTime())) return { date: zonedParts(at, tz).date, at };
  }
  throw new AthenaInputError(`Invalid ${label} '${raw}': use the local time there, YYYY-MM-DDTHH:MM (or YYYY-MM-DD for just the day)`);
}

// ---------- reading ----------

const TRIP_COLUMNS = `t.id, t.title, to_char(t.starts_on, 'YYYY-MM-DD') AS starts_on, to_char(t.ends_on, 'YYYY-MM-DD') AS ends_on,
  t.notes, t.source, t.archived_at, t.created_at, t.updated_at`;

const BOOKING_COLUMNS = `b.id, b.trip_id, b.kind, b.status, b.title, b.provider, b.reference, b.segment,
  to_char(b.start_date, 'YYYY-MM-DD') AS start_date, b.starts_at, b.start_tz, b.start_place, b.start_city,
  to_char(b.end_date, 'YYYY-MM-DD') AS end_date, b.ends_at, b.end_tz, b.end_place, b.end_city,
  b.seat, b.details, b.email_link, b.cancelled_at, b.cancel_email_link, b.previous_starts_at, b.owner_edited, b.source, b.source_ref, b.confidence,
  b.archived_at, b.created_at, b.updated_at`;

function bookingRow(r: Booking): Booking {
  return {
    ...r,
    starts_at: iso(r.starts_at),
    ends_at: iso(r.ends_at),
    previous_starts_at: iso(r.previous_starts_at),
    cancelled_at: iso(r.cancelled_at),
    archived_at: iso(r.archived_at),
    created_at: iso(r.created_at)!,
    updated_at: iso(r.updated_at)!,
  };
}

function tripRow(r: Omit<Trip, "bookings">, bookings: Booking[]): Trip {
  return { ...r, archived_at: iso(r.archived_at), created_at: iso(r.created_at)!, updated_at: iso(r.updated_at)!, bookings };
}

/** When a booking happens, for ordering: its instant, or mid-afternoon on its day when there's no time. */
function bookingOrder(b: Booking): number {
  if (b.starts_at) return Date.parse(b.starts_at);
  return zonedToInstant(b.start_date, "15:00", b.start_tz && isValidTimeZone(b.start_tz) ? b.start_tz : "UTC").getTime();
}

async function bookingsFor(tripIds: string[]): Promise<Map<string, Booking[]>> {
  const out = new Map<string, Booking[]>();
  if (!tripIds.length) return out;
  const rows = (await q<Booking>(`SELECT ${BOOKING_COLUMNS} FROM trip_bookings b WHERE b.trip_id = ANY($1::uuid[]) AND b.archived_at IS NULL`, [tripIds])).map(bookingRow);
  rows.sort((a, b) => bookingOrder(a) - bookingOrder(b));
  for (const b of rows) out.set(b.trip_id, [...(out.get(b.trip_id) ?? []), b]);
  return out;
}

export async function getTrip(id: string, opts: { includeArchived?: boolean } = {}): Promise<Trip | null> {
  if (!UUID_RE.test(id)) return null;
  const [row] = await q<Omit<Trip, "bookings">>(`SELECT ${TRIP_COLUMNS} FROM trips t WHERE t.id = $1 AND ($2::boolean OR t.archived_at IS NULL)`, [
    id,
    opts.includeArchived ?? false,
  ]);
  if (!row) return null;
  return tripRow(row, (await bookingsFor([id])).get(id) ?? []);
}

/**
 * Live trips with their bookings: upcoming and in progress first (soonest
 * first), then past ones (most recent first). `upcomingOnly` leaves out
 * trips that ended before the owner's today.
 */
export async function listTrips(opts: { upcomingOnly?: boolean; limit?: number; today?: string } = {}): Promise<Trip[]> {
  const today = opts.today ?? zonedToday(new Date(), await getOwnerTimeZone());
  const rows = await q<Omit<Trip, "bookings">>(
    `SELECT ${TRIP_COLUMNS} FROM trips t
     WHERE t.archived_at IS NULL AND (NOT $1::boolean OR t.ends_on IS NULL OR t.ends_on >= $2::date)`,
    [opts.upcomingOnly ?? false, today],
  );
  const bookings = await bookingsFor(rows.map((r) => r.id));
  const trips = rows.map((r) => tripRow(r, bookings.get(r.id) ?? []));
  const upcoming = trips.filter((t) => !t.ends_on || t.ends_on >= today).sort((a, b) => (a.starts_on ?? "").localeCompare(b.starts_on ?? ""));
  const past = trips.filter((t) => t.ends_on && t.ends_on < today).sort((a, b) => b.ends_on!.localeCompare(a.ends_on!));
  return [...upcoming, ...past].slice(0, opts.limit ?? 200);
}

/** Timed bookings starting in [from, to): the booking pushes. Cancelled ones, and anything archived, are left out. */
export async function listBookingsStarting(from: Date, to: Date): Promise<Booking[]> {
  return (
    await q<Booking>(
      `SELECT ${BOOKING_COLUMNS} FROM trip_bookings b JOIN trips t ON t.id = b.trip_id AND t.archived_at IS NULL
       WHERE b.archived_at IS NULL AND b.status <> 'cancelled' AND b.starts_at >= $1 AND b.starts_at < $2
       ORDER BY b.starts_at`,
      [from.toISOString(), to.toISOString()],
    )
  ).map(bookingRow);
}

export async function getBooking(id: string, opts: { includeArchived?: boolean } = {}): Promise<Booking | null> {
  if (!UUID_RE.test(id)) return null;
  const [row] = await q<Booking>(`SELECT ${BOOKING_COLUMNS} FROM trip_bookings b WHERE b.id = $1 AND ($2::boolean OR b.archived_at IS NULL)`, [
    id,
    opts.includeArchived ?? false,
  ]);
  return row ? bookingRow(row) : null;
}

/** A field the owner typed: trimmed, and no longer than its column is meant to hold. */
function owned(v: string | undefined, max: number, label: string): string | undefined {
  if (v === undefined) return undefined;
  const c = clean(v);
  if (c.length > max) throw new AthenaInputError(`${label} is too long (${max} characters at most)`);
  return c;
}

/** Start and end days for a trip the owner set: either may be missing, and the end can't come first. */
function tripDays(starts: string | null | undefined, ends: string | null | undefined): { starts: string | null; ends: string | null } {
  const a = localDate(starts, "start date") ?? null;
  const b = localDate(ends, "end date") ?? null;
  if (a && b && b < a) throw new AthenaInputError("The trip ends before it starts");
  return { starts: a ?? b, ends: b ?? a };
}

export interface TripFields {
  /** Where it's to: "Lisbon". */
  title: string;
  /** Which source made it, through which account and how (lib/provenance.ts); written when it's added. None: by hand. */
  provenance?: Provenance | null;
  starts_on?: string | null;
  ends_on?: string | null;
  notes?: string;
}

/** A trip the owner adds: a place and (if they know them) its dates. Its bookings are added to it after. */
export async function createTrip(input: TripFields): Promise<Trip> {
  const title = owned(input.title, 120, "The trip's name");
  if (!title) throw new AthenaInputError("A trip needs a name");
  const { starts, ends } = tripDays(input.starts_on, input.ends_on);
  const s = await sealer();
  const [row] = await q<{ id: string }>(
    `INSERT INTO trips (title, starts_on, ends_on, notes, source, source_id, connector_id, via) VALUES ($1, $2::date, $3::date, $4, $5, $6, $7, $8) RETURNING id`,
    [s.text(title), starts, ends, s.text((input.notes ?? "").trim()), MANUAL, ...provenanceValues(input.provenance)],
  );
  return (await getTrip(row.id))!;
}

/**
 * The owner renaming a trip, adding notes or, on a trip they added, moving
 * its dates. A trip from email takes its dates from its bookings.
 */
export async function updateTrip(id: string, patch: { title?: string; notes?: string; starts_on?: string | null; ends_on?: string | null }): Promise<Trip> {
  const title = patch.title === undefined ? null : owned(patch.title, 120, "The trip's name")!;
  if (title === "") throw new AthenaInputError("A trip needs a name");
  const datesGiven = patch.starts_on !== undefined || patch.ends_on !== undefined;
  const current = datesGiven ? await getTrip(id, { includeArchived: true }) : null;
  if (datesGiven && !current) throw new AthenaInputError(`Trip ${id} not found`, 404);
  if (current && current.source !== MANUAL) throw new AthenaInputError("This trip's dates follow its bookings. Change a booking instead.");
  const days = current
    ? tripDays(patch.starts_on === undefined ? current.starts_on : patch.starts_on, patch.ends_on === undefined ? current.ends_on : patch.ends_on)
    : null;
  const s = await sealer();
  const [row] = await q<{ id: string }>(
    `UPDATE trips SET title = COALESCE($2, title), notes = COALESCE($3, notes),
       starts_on = CASE WHEN $4::boolean THEN $5::date ELSE starts_on END,
       ends_on = CASE WHEN $4::boolean THEN $6::date ELSE ends_on END,
       updated_at = now() WHERE id = $1 RETURNING id`,
    [id, s.maybe(title), s.maybe(patch.notes ?? null), !!days, days?.starts ?? null, days?.ends ?? null],
  );
  if (!row) throw new AthenaInputError(`Trip ${id} not found`, 404);
  // Bookings outside the new dates still count: the trip stretches to hold them.
  if (days) await refreshTripDates(id);
  return (await getTrip(id, { includeArchived: true }))!;
}

// ---------- saving a booking ----------

export interface BookingInput {
  /** Update this booking (from a list Athena gave back), rather than matching by reference. */
  booking_id?: string;
  /** Put a new booking in this trip, rather than grouping it automatically. */
  trip_id?: string;
  kind: BookingKind;
  status?: BookingStatus;
  title: string;
  provider?: string;
  reference?: string;
  segment?: string;
  /** Local time where it starts: "YYYY-MM-DDTHH:MM", or "YYYY-MM-DD" for the day only. */
  start_local: string;
  /** IANA zone of where it starts. */
  start_tz: string;
  start_place?: string;
  start_city?: string;
  end_local?: string;
  end_tz?: string;
  end_place?: string;
  end_city?: string;
  seat?: string;
  details?: string;
  email_link?: string;
  /** The city or place the trip is to (for a flight home, where you're coming back from). */
  trip_destination?: string;
  source?: string | null;
  source_ref?: string | null;
  confidence?: number | null;
  /** Which source made it, through which account and how (lib/provenance.ts); written when it's added. None: by hand. */
  provenance?: Provenance | null;
}

/** A booking's text fields an email can fill in. */
type BookingText = "title" | "provider" | "segment" | "start_place" | "start_city" | "end_place" | "end_city" | "seat" | "details" | "email_link";

export interface SavedBooking {
  action: "created" | "updated" | "skipped";
  /** Why it was skipped: the owner archived the booking or its trip. */
  reason?: string;
  booking: Booking | null;
  trip: Trip | null;
  /** A new trip was started for it (so undoing the booking means the trip too). */
  new_trip?: boolean;
  /** Other bookings under the same reference, so a caller can pick one by id next time. */
  same_reference: Array<{ id: string; segment: string; title: string; start_date: string; status: BookingStatus }>;
}

interface Candidate {
  id: string;
  trip_id: string;
  kind: BookingKind;
  reference: string;
  segment: string;
  title: string;
  start_date: string;
  status: BookingStatus;
  archived: boolean;
  trip_archived: boolean;
  source: string | null;
}

/** Every booking (archived too) with this reference: by blind index, or by value for rows sealed before a key existed. */
async function withReference(ref: string): Promise<Candidate[]> {
  if (!ref) return [];
  const rows = await q<Candidate>(
    `SELECT b.id, b.trip_id, b.kind, b.reference, b.segment, b.title, to_char(b.start_date, 'YYYY-MM-DD') AS start_date, b.status,
            b.archived_at IS NOT NULL AS archived, t.archived_at IS NOT NULL AS trip_archived, b.source
     FROM trip_bookings b JOIN trips t ON t.id = b.trip_id
     WHERE b.reference_bidx = ANY($1::text[]) OR (b.reference_bidx IS NULL AND b.reference <> '')
     ORDER BY b.created_at`,
    [lookupIndexes("booking", ref)],
  );
  return rows.filter((r) => normaliseReference(r.reference) === ref);
}

const segmentKey = (s: string) => placeKey(s);

/**
 * Which existing booking an email is about. Same reference and kind, then:
 * the same segment when both name one; otherwise a booking starting within a
 * day (a moved time is the same leg; a return a week later is not).
 */
function matchBooking(candidates: Candidate[], kind: BookingKind, segment: string, startDate: string): Candidate | null {
  const same = candidates.filter((c) => c.kind === kind);
  const seg = segmentKey(segment);
  const named = seg ? same.find((c) => segmentKey(c.segment) === seg) : undefined;
  if (named) return named;
  const near = same
    .filter((c) => !(seg && segmentKey(c.segment)) && Math.abs(daysBetween(c.start_date, startDate)) <= 1)
    .sort((a, b) => Math.abs(daysBetween(a.start_date, startDate)) - Math.abs(daysBetween(b.start_date, startDate)));
  return near[0] ?? null;
}

/**
 * The saved booking an email's booking would update, if there is one: the
 * one named, else the same reference matched the way saveBooking matches.
 * The Inbox says "Update booking" rather than "Add to Trips".
 */
export async function bookingFor(input: Partial<Pick<BookingInput, "booking_id" | "kind" | "reference" | "segment" | "start_local">>): Promise<{ id: string; title: string; status: BookingStatus; owner_archived: boolean } | null> {
  const found = async (): Promise<Candidate | null> => {
    if (input.booking_id) {
      if (!UUID_RE.test(input.booking_id)) return null;
      const [row] = await q<Candidate>(
        `SELECT b.id, b.trip_id, b.kind, b.reference, b.segment, b.title, to_char(b.start_date, 'YYYY-MM-DD') AS start_date, b.status,
                b.archived_at IS NOT NULL AS archived, t.archived_at IS NOT NULL AS trip_archived, b.source
         FROM trip_bookings b JOIN trips t ON t.id = b.trip_id WHERE b.id = $1`,
        [input.booking_id],
      );
      return row ?? null;
    }
    const kind = input.kind && BOOKING_KINDS.includes(input.kind) ? input.kind : null;
    const ref = normaliseReference(input.reference ?? "");
    const day = /^\d{4}-\d{2}-\d{2}/.exec(input.start_local ?? "")?.[0];
    if (!kind || !ref || !day) return null;
    return matchBooking(await withReference(ref), kind, clean(input.segment), day);
  };
  const b = await found();
  return b ? { id: b.id, title: b.title, status: b.status, owner_archived: b.archived || b.trip_archived } : null;
}

/**
 * The trip a new booking belongs to. A live trip to the same place whose
 * dates are within three days of it; else one whose dates overlap it and that
 * shares a city with it (the flight home leaves from where you stayed);
 * else, if exactly one trip overlaps it, that one. Otherwise a new trip.
 */
async function tripFor(input: BookingInput, start: { date: string }, end: { date: string } | null, s: Sealer): Promise<{ id: string; created: boolean }> {
  const bStart = start.date;
  const bEnd = end && end.date > start.date ? end.date : start.date;
  const startCity = clean(input.start_city);
  const endCity = clean(input.end_city);
  const destination = clean(input.trip_destination) || (TRANSPORT.has(input.kind) ? endCity : startCity) || startCity || endCity;
  const dest = placeKey(destination);
  const cities = [startCity, endCity, destination].map(placeKey).filter(Boolean);

  const trips = await q<Omit<Trip, "bookings">>(
    `SELECT ${TRIP_COLUMNS} FROM trips t WHERE t.archived_at IS NULL AND (t.ends_on IS NULL OR t.ends_on >= $1::date - 7)`,
    [bStart],
  );
  const bookings = await bookingsFor(trips.map((t) => t.id));
  let best: { id: string; score: number; gap: number } | null = null;
  const overlapping: string[] = [];
  for (const t of trips) {
    const tStart = t.starts_on ?? bStart;
    const tEnd = t.ends_on ?? tStart;
    const overlap = bStart <= tEnd && bEnd >= tStart;
    const near = bStart <= addDays(tEnd, 3) && bEnd >= addDays(tStart, -3);
    const title = placeKey(t.title);
    const tripCities = new Set([title, ...(bookings.get(t.id) ?? []).flatMap((b) => [placeKey(b.start_city), placeKey(b.end_city)])].filter(Boolean));
    const destMatch = !!dest && !!title && (title === dest || title.includes(dest) || dest.includes(title));
    const cityMatch = cities.some((c) => tripCities.has(c));
    const score = destMatch && near ? 3 : overlap && cityMatch ? 2 : 0;
    if (overlap) overlapping.push(t.id);
    const gap = Math.abs(daysBetween(tStart, bStart));
    if (score && (!best || score > best.score || (score === best.score && gap < best.gap))) best = { id: t.id, score, gap };
  }
  if (best) return { id: best.id, created: false };
  if (overlapping.length === 1) return { id: overlapping[0], created: false };

  const title = destination || clean(input.title) || "Trip";
  const [row] = await q<{ id: string }>(
    // A trip a booking makes comes from where the booking came from.
    `INSERT INTO trips (title, starts_on, ends_on, source, source_id, connector_id, via) VALUES ($1, $2::date, $3::date, $4, $5, $6, $7) RETURNING id`,
    [s.text(title), bStart, bEnd, input.source ?? MANUAL, ...provenanceValues(input.provenance)],
  );
  return { id: row.id, created: true };
}

/**
 * Save a booking from an email: create it (grouped into a trip), or update
 * the one already saved for the same reference — a moved time marks it
 * changed and keeps the old start, a cancellation marks it cancelled.
 * Fields an update leaves empty keep what's there. A booking (or trip) the
 * owner archived is left alone.
 */
export async function saveBooking(input: BookingInput, opts: { byOwner?: boolean } = {}): Promise<SavedBooking> {
  const kind = oneOf(input.kind, BOOKING_KINDS, "kind");
  if (!kind) throw new AthenaInputError("A booking needs a kind");
  const status = oneOf(input.status, BOOKING_STATUSES, "status");
  const title = clean(input.title);
  if (!title) throw new AthenaInputError("A booking needs a title");
  const startTz = clean(input.start_tz);
  if (!isValidTimeZone(startTz)) throw new AthenaInputError(`Unknown time zone '${input.start_tz}': use an IANA zone like Europe/Lisbon`);
  const endTz = clean(input.end_tz) || startTz;
  if (!isValidTimeZone(endTz)) throw new AthenaInputError(`Unknown time zone '${input.end_tz}': use an IANA zone like Europe/Lisbon`);
  const start = parseLocal(input.start_local, startTz, "start");
  const end = input.end_local ? parseLocal(input.end_local, endTz, "end") : null;
  if (end?.at && start.at && end.at.getTime() < start.at.getTime()) throw new AthenaInputError("It ends before it starts. Check the end time and its time zone");
  if (input.trip_id && !UUID_RE.test(input.trip_id)) throw new AthenaInputError(`Invalid trip id '${input.trip_id}'`);
  const conf = confidence(input.confidence);
  const ref = normaliseReference(input.reference ?? "");
  const s = await sealer();

  // The owner adding one never merges into another by reference: they said it's new.
  const candidates = opts.byOwner ? [] : await withReference(ref);
  let existing: Candidate | null = null;
  if (input.booking_id) {
    const b = await getBooking(input.booking_id, { includeArchived: true });
    if (!b) throw new AthenaInputError(`Booking ${input.booking_id} not found`, 404);
    const [t] = await q<{ archived: boolean }>(`SELECT archived_at IS NOT NULL AS archived FROM trips WHERE id = $1`, [b.trip_id]);
    existing = { ...b, archived: !!b.archived_at, trip_archived: !!t?.archived };
  } else {
    existing = matchBooking(candidates, kind, clean(input.segment), start.date);
  }
  const others = (except: string | null) =>
    candidates
      .filter((c) => c.id !== except && !c.archived && !c.trip_archived)
      .map((c) => ({ id: c.id, segment: c.segment, title: c.title, start_date: c.start_date, status: c.status }));

  if (existing && (existing.archived || existing.trip_archived)) {
    return {
      action: "skipped",
      reason: existing.archived ? "The owner archived this booking." : "The owner archived this trip.",
      booking: null,
      trip: null,
      same_reference: others(existing.id),
    };
  }

  // Text an update leaves out (or sends empty) keeps what's there.
  const text = (v: string | undefined) => {
    const c = clean(v);
    return c ? s.text(c) : null;
  };

  if (existing) {
    const current = (await getBooking(existing.id, { includeArchived: true }))!;
    // What an email may change. A booking the owner added only gains what it's missing (a seat, a
    // terminal, the email); anything else is theirs. Fields the owner changed by hand stay as they are.
    const yours = current.source === MANUAL && !opts.byOwner;
    const edited = new Set(opts.byOwner ? [] : current.owner_edited);
    const may = (f: BookingText) => !edited.has(f) && (!yours || current[f] === "");
    const startLocked = yours || edited.has("start_local") || edited.has("start_tz");
    const endLocked = edited.has("end_local") || edited.has("end_tz") || (yours && current.end_date !== null);
    const was = current.starts_at ? Date.parse(current.starts_at) : null;
    const now = start.at ? start.at.getTime() : null;
    // Moved: a different start time, or a different day. Adding a time to the same day isn't a change.
    const moved = !startLocked && (now !== null && was !== null ? Math.abs(was - now) >= 60_000 : current.start_date !== start.date);
    let nextStatus: BookingStatus = current.status;
    // A cancellation always comes through, on a booking you added or whose status you set too.
    if (status === "cancelled") nextStatus = "cancelled";
    else if (yours || edited.has("status")) nextStatus = current.status;
    else if (moved || status === "changed") nextStatus = "changed";
    // Booked again after a cancellation.
    else if (status === "confirmed" && current.status === "cancelled") nextStatus = "confirmed";
    const maybe = (f: BookingText, v: string | undefined) => (may(f) ? text(v) : null);
    await q(
      `UPDATE trip_bookings SET
         status = $2,
         title = COALESCE($3, title), provider = COALESCE($4, provider), segment = COALESCE($5, segment),
         start_date = $6::date, starts_at = COALESCE($7::timestamptz, CASE WHEN $8::boolean THEN NULL ELSE starts_at END),
         start_tz = $9, start_place = COALESCE($10, start_place), start_city = COALESCE($11, start_city),
         end_date = COALESCE($12::date, end_date), ends_at = COALESCE($13::timestamptz, ends_at),
         end_tz = COALESCE($14, end_tz), end_place = COALESCE($15, end_place), end_city = COALESCE($16, end_city),
         seat = COALESCE($17, seat), details = COALESCE($18, details), email_link = COALESCE($19, email_link),
         previous_starts_at = CASE WHEN $20::boolean THEN starts_at ELSE previous_starts_at END,
         reference = CASE WHEN reference = '' THEN COALESCE($21, reference) ELSE reference END,
         reference_bidx = CASE WHEN reference = '' THEN COALESCE($22, reference_bidx) ELSE reference_bidx END,
         source_ref = COALESCE($23, source_ref), confidence = COALESCE($24, confidence),
         cancelled_at = CASE WHEN $2 <> 'cancelled' THEN NULL WHEN $25::boolean THEN COALESCE(cancelled_at, now()) ELSE cancelled_at END,
         cancel_email_link = CASE WHEN $2 <> 'cancelled' THEN '' WHEN $25::boolean AND $26::text IS NOT NULL THEN $26 ELSE cancel_email_link END,
         updated_at = now()
       WHERE id = $1`,
      [
        existing.id,
        nextStatus,
        yours ? null : maybe("title", title),
        maybe("provider", input.provider),
        maybe("segment", input.segment),
        startLocked ? current.start_date : start.date,
        startLocked ? null : start.at?.toISOString() ?? null,
        // A day-only start replacing a timed one: the time is no longer known.
        start.at === null && moved,
        s.text(startLocked ? current.start_tz : startTz),
        maybe("start_place", input.start_place),
        maybe("start_city", input.start_city),
        endLocked ? null : end?.date ?? null,
        endLocked ? null : end?.at?.toISOString() ?? null,
        endLocked || !input.end_local ? null : s.text(endTz),
        maybe("end_place", input.end_place),
        maybe("end_city", input.end_city),
        maybe("seat", input.seat),
        maybe("details", input.details),
        maybe("email_link", input.email_link),
        moved && was !== null,
        edited.has("reference") ? null : text(input.reference),
        ref && !edited.has("reference") ? s.index("booking", ref) : null,
        yours ? null : input.source_ref ?? null,
        yours ? null : conf,
        // Which email cancelled it, so the booking can say so.
        !opts.byOwner && status === "cancelled",
        text(input.email_link),
      ],
    );
    await refreshTripDates(existing.trip_id);
    return {
      action: "updated",
      booking: await getBooking(existing.id, { includeArchived: true }),
      trip: await getTrip(existing.trip_id, { includeArchived: true }),
      same_reference: others(existing.id),
    };
  }

  // New: into the trip it belongs to (an explicit one, the one its reference is already in, or by place and dates).
  let tripId = input.trip_id ?? null;
  if (tripId) {
    const [t] = await q<{ id: string }>(`SELECT id FROM trips WHERE id = $1 AND archived_at IS NULL`, [tripId]);
    if (!t) throw new AthenaInputError(`Trip ${tripId} not found`, 404);
  }
  tripId ??= candidates.find((c) => !c.archived && !c.trip_archived)?.trip_id ?? null;
  let newTrip = false;
  if (!tripId) {
    const found = await tripFor({ ...input, kind }, start, end, s);
    tripId = found.id;
    newTrip = found.created;
  }
  const [row] = await q<{ id: string }>(
    `INSERT INTO trip_bookings (trip_id, kind, status, title, provider, reference, reference_bidx, segment,
       start_date, starts_at, start_tz, start_place, start_city, end_date, ends_at, end_tz, end_place, end_city,
       seat, details, email_link, source, source_ref, confidence, cancelled_at, cancel_email_link, source_id, connector_id, via)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::date, $10::timestamptz, $11, $12, $13, $14::date, $15::timestamptz, $16, $17, $18,
       $19, $20, $21, $22, $23, $24,
       CASE WHEN $25::boolean THEN now() END, CASE WHEN $25::boolean THEN $21 ELSE '' END, $26, $27, $28)
     RETURNING id`,
    [
      tripId,
      kind,
      status ?? "confirmed",
      s.text(title),
      s.text(clean(input.provider)),
      s.text(clean(input.reference)),
      ref ? s.index("booking", ref) : null,
      s.text(clean(input.segment)),
      start.date,
      start.at?.toISOString() ?? null,
      s.text(startTz),
      s.text(clean(input.start_place)),
      s.text(clean(input.start_city)),
      end?.date ?? null,
      end?.at?.toISOString() ?? null,
      s.text(input.end_local ? endTz : ""),
      s.text(clean(input.end_place)),
      s.text(clean(input.end_city)),
      s.text(clean(input.seat)),
      s.text(clean(input.details)),
      s.text(clean(input.email_link)),
      input.source ?? "manual",
      input.source_ref ?? null,
      conf,
      !opts.byOwner && status === "cancelled",
      ...provenanceValues(input.provenance),
    ],
  );
  await refreshTripDates(tripId);
  return {
    action: "created",
    new_trip: newTrip,
    booking: await getBooking(row.id, { includeArchived: true }),
    trip: await getTrip(tripId, { includeArchived: true }),
    same_reference: others(row.id),
  };
}

// ---------- purchases ----------

const PURCHASE_COLUMNS = `p.id, p.retailer, p.items, p.order_number, to_char(p.ordered_on, 'YYYY-MM-DD') AS ordered_on, p.status, p.status_at,
  to_char(p.expected_on, 'YYYY-MM-DD') AS expected_on, p.delivered_at, p.carrier, p.tracking_number, p.tracking_url, p.email_link,
  p.owner_edited, p.source, p.source_ref, p.confidence, p.archived_at, p.created_at, p.updated_at`;

type PurchaseRow = Omit<Purchase, "updates">;

async function withUpdates(rows: PurchaseRow[]): Promise<Purchase[]> {
  if (!rows.length) return [];
  const updates = await q<PurchaseUpdate & { purchase_id: string }>(
    `SELECT id, purchase_id, status, at, detail, email_link FROM purchase_updates WHERE purchase_id = ANY($1::uuid[]) ORDER BY at, created_at`,
    [rows.map((r) => r.id)],
  );
  const by = new Map<string, PurchaseUpdate[]>();
  for (const { purchase_id, ...u } of updates) by.set(purchase_id, [...(by.get(purchase_id) ?? []), { ...u, at: iso(u.at)! }]);
  return rows.map((r) => ({
    ...r,
    status_at: iso(r.status_at)!,
    delivered_at: iso(r.delivered_at),
    archived_at: iso(r.archived_at),
    created_at: iso(r.created_at)!,
    updated_at: iso(r.updated_at)!,
    updates: by.get(r.id) ?? [],
  }));
}

export async function getPurchase(id: string, opts: { includeArchived?: boolean } = {}): Promise<Purchase | null> {
  if (!UUID_RE.test(id)) return null;
  const rows = await q<PurchaseRow>(`SELECT ${PURCHASE_COLUMNS} FROM purchases p WHERE p.id = $1 AND ($2::boolean OR p.archived_at IS NULL)`, [
    id,
    opts.includeArchived ?? false,
  ]);
  return (await withUpdates(rows))[0] ?? null;
}

/**
 * Live purchases: still on their way first (soonest expected first), then
 * the settled ones (delivered, returned, refunded, cancelled), most recent first.
 */
export async function listPurchases(opts: { inProgressOnly?: boolean; limit?: number } = {}): Promise<Purchase[]> {
  const rows = await q<PurchaseRow>(
    `SELECT ${PURCHASE_COLUMNS} FROM purchases p
     WHERE p.archived_at IS NULL AND (NOT $1::boolean OR NOT (p.status = ANY($2::text[])))`,
    [opts.inProgressOnly ?? false, SETTLED_STATUSES],
  );
  const settled = (p: PurchaseRow) => SETTLED_STATUSES.includes(p.status);
  const time = (v: unknown) => Date.parse(iso(v) ?? "") || 0;
  rows.sort((a, b) => {
    if (settled(a) !== settled(b)) return settled(a) ? 1 : -1;
    if (!settled(a)) return (a.expected_on ?? "9999").localeCompare(b.expected_on ?? "9999") || time(b.status_at) - time(a.status_at);
    return time(b.status_at) - time(a.status_at);
  });
  return withUpdates(rows.slice(0, opts.limit ?? 300));
}

export interface PurchaseInput {
  /** Update this purchase (from an earlier answer), rather than matching by order number. */
  purchase_id?: string;
  retailer?: string;
  order_number?: string;
  items?: string[];
  ordered_on?: string | null;
  status: PurchaseStatus;
  /** When this status happened: the email's time, ISO 8601. Defaults to now. */
  status_at?: string;
  expected_on?: string | null;
  carrier?: string;
  tracking_number?: string;
  tracking_url?: string;
  /** One short line for the timeline: "Left with a neighbour", "New delivery day Thursday". */
  detail?: string;
  email_link?: string;
  source?: string | null;
  source_ref?: string | null;
  confidence?: number | null;
  /** Which source made it, through which account and how (lib/provenance.ts); written when it's added. None: by hand. */
  provenance?: Provenance | null;
}

export interface SavedPurchase {
  action: "created" | "updated" | "restored" | "skipped";
  reason?: string;
  purchase: Purchase | null;
}

interface PurchaseCandidate extends MatchCandidate {
  tracking_number: string;
  carrier: string;
  tracking_url: string;
  status_at: string;
  expected_on: string | null;
  delivered_at: string | null;
  archived_by_athena: boolean;
  source: string | null;
  owner_edited: string[];
}

const CANDIDATE_COLUMNS = `p.id, p.retailer, p.order_number, p.tracking_number, p.carrier, p.tracking_url, p.items, p.status, p.status_at,
  to_char(p.ordered_on, 'YYYY-MM-DD') AS ordered_on, to_char(p.expected_on, 'YYYY-MM-DD') AS expected_on, p.delivered_at, p.created_at,
  p.archived_at IS NOT NULL AS archived, p.archived_by_athena, p.source, p.owner_edited,
  COALESCE((SELECT array_agg(pp.tracking_number ORDER BY pp.created_at) FROM purchase_parcels pp WHERE pp.purchase_id = p.id), '{}') AS parcels`;

type CandidateRow = Omit<PurchaseCandidate, "tracking_numbers" | "owners"> & { parcels: string[] };

function candidate(row: CandidateRow): PurchaseCandidate {
  const { parcels, ...rest } = row;
  return {
    ...rest,
    status_at: iso(rest.status_at)!,
    delivered_at: iso(rest.delivered_at),
    tracking_numbers: [rest.tracking_number, ...(parcels ?? [])].filter(Boolean),
    owners: rest.source === MANUAL || (rest.owner_edited ?? []).length > 0,
  };
}

async function purchaseById(id: string): Promise<PurchaseCandidate | null> {
  const [row] = await q<CandidateRow>(`SELECT ${CANDIDATE_COLUMNS} FROM purchases p WHERE p.id = $1`, [id]);
  return row ? candidate(row) : null;
}

/**
 * What an email could be about, opened: the purchases with its order or
 * tracking number (by blind index, any parcel's), the recent live ones (the
 * shop and items can only be compared opened), and
 * rows from before encryption that have no index. Live first, newest first.
 */
async function purchaseCandidates(order: string, tracking: string, at: Date): Promise<PurchaseCandidate[]> {
  const rows = await q<CandidateRow>(
    `SELECT ${CANDIDATE_COLUMNS}
     FROM purchases p
     WHERE p.order_bidx = ANY($1::text[]) OR p.tracking_bidx = ANY($2::text[])
        OR p.id IN (SELECT purchase_id FROM purchase_parcels WHERE tracking_bidx = ANY($2::text[]) OR (tracking_bidx IS NULL AND tracking_number <> ''))
        OR (p.order_bidx IS NULL AND p.tracking_bidx IS NULL AND (p.order_number <> '' OR p.tracking_number <> ''))
        OR (p.archived_at IS NULL AND p.created_at > LEAST(now(), $3::timestamptz) - make_interval(days => $4::int))
     ORDER BY p.archived_at NULLS FIRST, p.created_at DESC`,
    [order ? lookupIndexes("order", order) : [], tracking ? lookupIndexes("tracking", tracking) : [], at.toISOString(), MATCH_DAYS * 2],
  );
  return rows.map(candidate);
}

/** The purchase an email is about (lib/purchase-match.ts has the rules), and the candidates it was picked from. */
async function findPurchase(email: MatchEmail): Promise<{ found: PurchaseCandidate | null; candidates: PurchaseCandidate[] }> {
  const order = normaliseReference(email.order_number ?? "");
  const tracking = normaliseReference(email.tracking_number ?? "");
  const items = (email.items ?? []).filter(Boolean);
  if (!order && !tracking && !items.length) return { found: null, candidates: [] };
  const candidates = await purchaseCandidates(order, tracking, email.at);
  const hit = matchPurchase(email, candidates);
  return { found: (hit?.candidate as PurchaseCandidate | undefined) ?? null, candidates };
}

/**
 * The saved order a delivery update would move on, if there is one: the one
 * named, else the one savePurchase would match.
 * The Inbox says "Update status" rather than "Add to Purchases".
 */
export async function purchaseFor(
  input: Partial<Pick<PurchaseInput, "purchase_id" | "order_number" | "tracking_number" | "retailer" | "items" | "status_at">>,
): Promise<{ id: string; status: PurchaseStatus; owner_archived: boolean } | null> {
  let row: PurchaseCandidate | null = null;
  if (input.purchase_id) {
    if (!UUID_RE.test(input.purchase_id)) return null;
    row = await purchaseById(input.purchase_id);
  } else {
    const at = input.status_at ? new Date(input.status_at) : new Date();
    row = (
      await findPurchase({
        retailer: clean(input.retailer),
        order_number: input.order_number,
        tracking_number: input.tracking_number,
        items: (input.items ?? []).map(clean).filter(Boolean),
        at: Number.isNaN(at.getTime()) ? new Date() : at,
      })
    ).found;
  }
  return row ? { id: row.id, status: row.status, owner_archived: row.archived && !row.archived_by_athena } : null;
}

/** Keep a parcel's tracking number with its order, once, so a later email about that parcel finds it. */
async function rememberParcel(purchaseId: string, parcel: { tracking_number?: string; carrier?: string; tracking_url?: string }, s: Sealer): Promise<void> {
  const number = clean(parcel.tracking_number);
  const key = normaliseReference(number);
  if (!key) return;
  const [row] = await q<{ parcels: string[] }>(`SELECT COALESCE(array_agg(tracking_number), '{}') AS parcels FROM purchase_parcels WHERE purchase_id = $1`, [purchaseId]);
  if ((row?.parcels ?? []).some((t) => normaliseReference(t) === key)) return;
  await q(`INSERT INTO purchase_parcels (purchase_id, tracking_number, tracking_bidx, carrier, tracking_url) VALUES ($1, $2, $3, $4, $5)`, [
    purchaseId,
    s.text(number),
    s.index("tracking", key),
    s.text(clean(parcel.carrier)),
    s.text(clean(parcel.tracking_url)),
  ]);
}

/**
 * A purchase Athena started from a carrier's email turns out to be a parcel
 * of an order it already has: its timeline, items and parcels move to the
 * order, which takes its status if that's newer, and it goes.
 */
async function foldInto(target: PurchaseCandidate, stray: PurchaseCandidate, s: Sealer): Promise<void> {
  await q(`UPDATE purchase_updates SET purchase_id = $1 WHERE purchase_id = $2`, [target.id, stray.id]);
  // Its current tracking number joins the order's parcels, so the order still knows it once it has another.
  await rememberParcel(target.id, { tracking_number: stray.tracking_number, carrier: stray.carrier, tracking_url: stray.tracking_url }, s);
  await q(`UPDATE purchase_parcels SET purchase_id = $1 WHERE purchase_id = $2`, [target.id, stray.id]);
  const items = mergeItems(target.items, stray.items);
  const newer = !target.owners && Date.parse(stray.status_at) > Date.parse(target.status_at);
  await q(
    `UPDATE purchases SET
       items = CASE WHEN $2::boolean THEN $3::text[] ELSE items END,
       status = CASE WHEN $4::boolean THEN $5 ELSE status END,
       status_at = CASE WHEN $4::boolean THEN $6::timestamptz ELSE status_at END,
       delivered_at = CASE WHEN $4::boolean THEN $7::timestamptz ELSE delivered_at END,
       expected_on = COALESCE(expected_on, $8::date),
       carrier = CASE WHEN carrier = '' THEN $9 ELSE carrier END,
       tracking_number = CASE WHEN tracking_number = '' THEN $10 ELSE tracking_number END,
       tracking_bidx = CASE WHEN tracking_number = '' THEN $11 ELSE tracking_bidx END,
       tracking_url = CASE WHEN tracking_url = '' THEN $12 ELSE tracking_url END,
       updated_at = now()
     WHERE id = $1`,
    [
      target.id,
      items.length > target.items.length && !target.owners,
      s.list(items),
      newer,
      stray.status,
      stray.status_at,
      stray.delivered_at,
      stray.expected_on,
      s.text(stray.carrier),
      s.text(stray.tracking_number),
      stray.tracking_number ? s.index("tracking", normaliseReference(stray.tracking_number)) : null,
      s.text(stray.tracking_url),
    ],
  );
  await q(`DELETE FROM purchases WHERE id = $1`, [stray.id]);
}

/**
 * Save an order or a delivery update. The first email for an order creates
 * it; later ones for the same order (lib/purchase-match.ts: its order number,
 * any parcel's tracking number, or the shop and items) move its
 * status on — unless they're older than what's already known, which only
 * adds them to the timeline — and fill in carrier, tracking and expected day.
 * Something the owner archived is left alone; something Athena archived
 * after delivery comes back if it moves again (a return, a refund).
 */
export async function savePurchase(input: PurchaseInput, opts: { byOwner?: boolean; keepArchived?: boolean } = {}): Promise<SavedPurchase> {
  const status = oneOf(input.status, PURCHASE_STATUSES, "status");
  if (!status) throw new AthenaInputError("A purchase update needs a status");
  const at = input.status_at ? new Date(input.status_at) : new Date();
  if (Number.isNaN(at.getTime())) throw new AthenaInputError(`Invalid status_at '${input.status_at}': use an ISO 8601 time`);
  const ordered = localDate(input.ordered_on, "ordered_on");
  const expected = localDate(input.expected_on, "expected_on");
  const conf = confidence(input.confidence);
  const retailer = clean(input.retailer);
  const order = normaliseReference(input.order_number ?? "");
  const tracking = normaliseReference(input.tracking_number ?? "");
  const items = (input.items ?? []).map(clean).filter(Boolean).slice(0, 30);
  const s = await sealer();

  let existing: PurchaseCandidate | null = null;
  let parcelmates: PurchaseCandidate[] = [];
  const email: MatchEmail = { retailer, order_number: input.order_number, tracking_number: input.tracking_number, items, at };
  if (input.purchase_id) {
    if (!UUID_RE.test(input.purchase_id)) throw new AthenaInputError(`Invalid purchase id '${input.purchase_id}'`);
    existing = await purchaseById(input.purchase_id);
    if (!existing) throw new AthenaInputError(`Purchase ${input.purchase_id} not found`, 404);
  } else {
    const { found, candidates } = await findPurchase(email);
    existing = found;
    // This parcel already has a purchase of its own, from the carrier's email: fold it into the order.
    const stray = found && !opts.byOwner && !found.archived ? strayParcel(email, found, candidates) : null;
    if (stray && found) {
      await foldInto(found, stray as PurchaseCandidate, s);
      existing = await purchaseById(found.id);
    }
    if (found && !opts.byOwner) parcelmates = sameParcel(email, found, candidates) as PurchaseCandidate[];
  }

  if (!existing) {
    if (!retailer) throw new AthenaInputError("A new purchase needs the retailer");
    if (!order && !tracking) throw new AthenaInputError("A new purchase needs its order number (or, for a carrier's email, the tracking number)");
    const [row] = await q<{ id: string }>(
      `INSERT INTO purchases (retailer, items, order_number, order_bidx, ordered_on, status, status_at, expected_on, delivered_at,
         carrier, tracking_number, tracking_bidx, tracking_url, email_link, source, source_ref, confidence, source_id, connector_id, via)
       VALUES ($1, $2::text[], $3, $4, $5::date, $6, $7::timestamptz, $8::date, $9::timestamptz, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
       RETURNING id`,
      [
        s.text(retailer),
        s.list(items),
        s.text(clean(input.order_number)),
        order ? s.index("order", order) : null,
        ordered ?? (status === "ordered" ? zonedParts(at, await getOwnerTimeZone()).date : null),
        status,
        at.toISOString(),
        expected ?? null,
        status === "delivered" ? at.toISOString() : null,
        s.text(clean(input.carrier)),
        s.text(clean(input.tracking_number)),
        tracking ? s.index("tracking", tracking) : null,
        s.text(clean(input.tracking_url)),
        s.text(clean(input.email_link)),
        input.source ?? "manual",
        input.source_ref ?? null,
        conf,
        ...provenanceValues(input.provenance),
      ],
    );
    await addUpdate(row.id, status, at, input, s);
    await rememberParcel(row.id, input, s);
    return { action: "created", purchase: await getPurchase(row.id, { includeArchived: true }) };
  }

  if (existing.archived && !existing.archived_by_athena) {
    return { action: "skipped", reason: "The owner archived this purchase.", purchase: null };
  }
  // A file import (the Amazon export) fills in history: it never brings back an order that settled and left.
  if (existing.archived && opts.keepArchived) {
    return { action: "skipped", reason: "Already settled and put away.", purchase: null };
  }
  const restoring = existing.archived;
  // An email older than what's known (a rerun reading the dispatch notice after the delivery one) only joins the timeline.
  // The owner saying where it's got to always wins.
  // An order the owner added keeps their shop, items, order number and days: an email only moves its
  // status on and brings the carrier and tracking. Fields the owner changed by hand stay as they are,
  // except that a status they set can still move forward ("Dispatched" to "Delivered").
  const yours = existing.source === MANUAL && !opts.byOwner;
  const edited = new Set(opts.byOwner ? [] : existing.owner_edited ?? []);
  const may = (f: keyof PurchaseFields) => !edited.has(f) && !(yours && OWNER_ORDER_FIELDS.has(f));
  const forwardOnly = yours || edited.has("status");
  // For those, a step forward applies whenever its email was sent: the time on a status you set is when you
  // set it, so yesterday's "Dispatched" still moves on an order you added this morning.
  const later = at.getTime() >= Date.parse(iso(existing.status_at)!);
  // A cancellation always comes through, even on an order you added or whose status you set.
  const newer = opts.byOwner || (forwardOnly && status === "cancelled") || (forwardOnly ? isForward(existing.status, status) && (STAGE[status] > STAGE[existing.status] || later) : later);
  const text = (v: string | undefined) => {
    const c = clean(v);
    return c ? s.text(c) : null;
  };
  const allowed = (f: keyof PurchaseFields, v: string | undefined) => (may(f) ? text(v) : null);
  const merged = items.length && may("items")
    ? (() => {
        // An item that went back ("Kettle (returned)", from the Amazon export) takes the plain one's place.
        const have = existing.items.map((i) => items.find((x) => x.toLowerCase() === `${i}${RETURNED}`.toLowerCase()) ?? i);
        // A parcel's email naming a thing a little differently ("Kindle Paperwhite (16 GB)") doesn't add it twice.
        return mergeItems(have, items);
      })()
    : null;
  // The order's tracking number moves on to this parcel's: keep the one it had, so its parcel is still found.
  if (tracking && may("tracking_number")) {
    await rememberParcel(existing.id, { tracking_number: existing.tracking_number, carrier: existing.carrier, tracking_url: existing.tracking_url }, s);
    await rememberParcel(existing.id, input, s);
  }
  await q(
    `UPDATE purchases SET
       status = CASE WHEN $2::boolean THEN $3 ELSE status END,
       status_at = CASE WHEN $2::boolean THEN $4::timestamptz ELSE status_at END,
       delivered_at = CASE WHEN $2::boolean AND $3 = 'delivered' THEN $4::timestamptz ELSE delivered_at END,
       expected_on = CASE WHEN $5::date IS NOT NULL AND ($2::boolean OR expected_on IS NULL) THEN $5::date ELSE expected_on END,
       retailer = CASE WHEN retailer = '' THEN COALESCE($6, retailer) ELSE retailer END,
       items = COALESCE($7::text[], items),
       order_number = CASE WHEN order_number = '' THEN COALESCE($8, order_number) ELSE order_number END,
       order_bidx = CASE WHEN order_number = '' THEN COALESCE($9, order_bidx) ELSE order_bidx END,
       ordered_on = COALESCE(ordered_on, $10::date),
       carrier = COALESCE($11, carrier),
       tracking_number = COALESCE($12, tracking_number),
       tracking_bidx = COALESCE($13, tracking_bidx),
       tracking_url = COALESCE($14, tracking_url),
       email_link = CASE WHEN email_link = '' THEN COALESCE($15, email_link) ELSE email_link END,
       source_ref = COALESCE($16, source_ref),
       confidence = COALESCE($17, confidence),
       archived_at = CASE WHEN $18::boolean THEN NULL ELSE archived_at END,
       archived_by_athena = CASE WHEN $18::boolean THEN false ELSE archived_by_athena END,
       updated_at = now()
     WHERE id = $1`,
    [
      existing.id,
      newer,
      status,
      at.toISOString(),
      may("expected_on") ? expected ?? null : null,
      allowed("retailer", input.retailer),
      merged ? s.list(merged) : null,
      allowed("order_number", input.order_number),
      order && may("order_number") ? s.index("order", order) : null,
      may("ordered_on") ? ordered ?? null : null,
      allowed("carrier", input.carrier),
      allowed("tracking_number", input.tracking_number),
      tracking && may("tracking_number") ? s.index("tracking", tracking) : null,
      allowed("tracking_url", input.tracking_url),
      text(input.email_link),
      yours ? null : input.source_ref ?? null,
      yours ? null : conf,
      restoring,
    ],
  );
  await addUpdate(existing.id, status, at, input, s);
  // The other orders packed in this parcel move on with it: the status, carrier and timeline, not this email's items.
  for (const mate of parcelmates) {
    await savePurchase({ ...input, purchase_id: mate.id, retailer: undefined, order_number: undefined, items: undefined }, opts);
  }
  return { action: restoring ? "restored" : "updated", purchase: await getPurchase(existing.id, { includeArchived: true }) };
}

/** How an import marks an item that went back (lib/amazon-export.ts RETURNED_SUFFIX). */
const RETURNED = " (returned)";

/** What an email never changes on an order the owner added. */
const OWNER_ORDER_FIELDS = new Set<keyof PurchaseFields>(["retailer", "items", "order_number", "ordered_on", "expected_on"]);

/** How far along an order is, so an email can only move one forward (a late "Dispatched" after "Delivered" doesn't). */
const STAGE: Record<PurchaseStatus, number> = { ordered: 0, dispatched: 1, delayed: 1, out_for_delivery: 2, delivered: 3, cancelled: 3, returned: 4, refunded: 5 };
const isForward = (from: PurchaseStatus, to: PurchaseStatus) => from === to || STAGE[to] > STAGE[from] || (STAGE[to] === STAGE[from] && STAGE[to] === 1);

/** One step on the timeline; the same status within 12 hours is the same step (a rerun, a second email about it). */
async function addUpdate(purchaseId: string, status: PurchaseStatus, at: Date, input: PurchaseInput, s: Sealer): Promise<void> {
  const [same] = await q<{ id: string }>(
    `SELECT id FROM purchase_updates WHERE purchase_id = $1 AND status = $2 AND abs(extract(epoch FROM at - $3::timestamptz)) < 43200 LIMIT 1`,
    [purchaseId, status, at.toISOString()],
  );
  const detail = clean(input.detail);
  const link = clean(input.email_link);
  if (same) {
    if (detail || link) {
      await q(`UPDATE purchase_updates SET detail = COALESCE($2, detail), email_link = COALESCE($3, email_link) WHERE id = $1`, [
        same.id,
        detail ? s.text(detail) : null,
        link ? s.text(link) : null,
      ]);
    }
    return;
  }
  await q(`INSERT INTO purchase_updates (purchase_id, status, at, detail, email_link) VALUES ($1, $2, $3::timestamptz, $4, $5)`, [
    purchaseId,
    status,
    at.toISOString(),
    s.text(detail),
    s.text(link),
  ]);
}

/** The owner saying where something's got to ("It arrived"). */
export async function setPurchaseStatus(id: string, status: PurchaseStatus): Promise<Purchase> {
  const saved = await savePurchase({ purchase_id: id, status, detail: "Marked by you", source_ref: null }, { byOwner: true });
  if (!saved.purchase) throw new AthenaInputError(`Purchase ${id} not found`, 404);
  return saved.purchase;
}

/**
 * Settled purchases quietly leave 30 days after they settled: archived (never
 * deleted), marked as Athena's doing so a later email can bring them back.
 * Ones the owner restored, and ones the owner added, stay put. Returns how many went.
 */
export async function archiveSettledPurchases(now: Date = new Date(), days = 30): Promise<number> {
  const rows = await q<{ id: string }>(
    `UPDATE purchases SET archived_at = $1::timestamptz, archived_by_athena = true
     WHERE archived_at IS NULL AND NOT stay_visible AND source IS DISTINCT FROM 'manual' AND status = ANY($2::text[])
       AND status_at < $1::timestamptz - make_interval(days => $3::int)
     RETURNING id`,
    [now.toISOString(), SETTLED_STATUSES, days],
  );
  return rows.length;
}

// ---------- the owner's day ----------

/** Today in the owner's zone, and the zone: what the briefing, pushes and MCP reads use. */
export async function ownerToday(now: Date = new Date()): Promise<{ today: string; tz: string }> {
  const tz = await getOwnerTimeZone();
  return { today: zonedToday(now, tz), tz };
}

// ---------- the owner's own bookings and orders ----------

/** A booking as the owner edits it: local times where it happens, like the collector gives them. */
export interface BookingFields {
  kind: BookingKind;
  status: BookingStatus;
  title: string;
  provider: string;
  reference: string;
  segment: string;
  /** "YYYY-MM-DDTHH:MM" in start_tz, or "YYYY-MM-DD" for the day only. */
  start_local: string;
  start_tz: string;
  start_place: string;
  start_city: string;
  /** "" when there's no end. */
  end_local: string;
  end_tz: string;
  end_place: string;
  end_city: string;
  seat: string;
  details: string;
}

const localOf = (date: string | null, at: string | null, tz: string): string => {
  if (!date) return "";
  if (!at) return date;
  const p = zonedParts(new Date(at), tz && isValidTimeZone(tz) ? tz : "UTC");
  return `${p.date}T${p.time}`;
};

/** A booking's fields as the owner sees them, for a form or an Undo. */
export function bookingFields(b: Booking): BookingFields {
  return {
    kind: b.kind,
    status: b.status,
    title: b.title,
    provider: b.provider,
    reference: b.reference,
    segment: b.segment,
    start_local: localOf(b.start_date, b.starts_at, b.start_tz),
    start_tz: b.start_tz,
    start_place: b.start_place,
    start_city: b.start_city,
    end_local: localOf(b.end_date, b.ends_at, b.end_tz || b.start_tz),
    end_tz: b.end_tz,
    end_place: b.end_place,
    end_city: b.end_city,
    seat: b.seat,
    details: b.details,
  };
}

/**
 * A booking the owner adds, in a trip they name or (with none) grouped like an email's.
 * If an email already brought in the same booking (same reference, kind and day), the two
 * become one: what the owner gave replaces the email's, and stays theirs; the rest is kept.
 * `before` is then what it was, for an Undo.
 */
export async function addBooking(
  input: Omit<BookingInput, "booking_id" | "source" | "source_ref" | "confidence">,
): Promise<SavedBooking & { before?: { fields: BookingFields; edited: string[] } }> {
  checkBookingText(input);
  const kind = oneOf(input.kind, BOOKING_KINDS, "kind");
  const ref = normaliseReference(input.reference ?? "");
  const startTz = clean(input.start_tz);
  if (kind && ref && isValidTimeZone(startTz)) {
    const start = parseLocal(input.start_local, startTz, "start");
    const candidates = (await withReference(ref)).filter((c) => !c.archived && !c.trip_archived);
    const match = matchBooking(candidates, kind, clean(input.segment), start.date);
    if (match && match.source !== MANUAL) {
      const current = (await getBooking(match.id))!;
      const given = Object.fromEntries(
        Object.entries({ ...input, kind }).filter(([k, v]) => k in bookingFields(current) && typeof v === "string" && clean(v) !== ""),
      ) as Partial<BookingFields>;
      const before = { fields: bookingFields(current), edited: current.owner_edited };
      const booking = await editBooking(match.id, given);
      return {
        action: "updated",
        booking,
        trip: await getTrip(booking.trip_id, { includeArchived: true }),
        same_reference: candidates.filter((c) => c.id !== match.id).map((c) => ({ id: c.id, segment: c.segment, title: c.title, start_date: c.start_date, status: c.status })),
        before,
      };
    }
  }
  return saveBooking({ ...input, source: MANUAL, source_ref: null, confidence: null, provenance: provenanceIn("manual") }, { byOwner: true });
}

function checkBookingText(input: Partial<BookingFields> & { trip_destination?: string }) {
  owned(input.title, 160, "The booking's name");
  owned(input.provider, 120, "Who it's with");
  owned(input.reference, 80, "The reference");
  owned(input.segment, 60, "The part");
  owned(input.start_place, 200, "Where it starts");
  owned(input.start_city, 80, "The city");
  owned(input.end_place, 200, "Where it ends");
  owned(input.end_city, 80, "The city");
  owned(input.seat, 60, "The seat");
  owned(input.details, 300, "The details");
  owned(input.trip_destination, 120, "The trip's name");
}

/**
 * The owner changing a booking, any booking (email ones too): what they give
 * replaces what's there, "" clears it, and a new time is a correction, not a
 * schedule change, so it isn't marked "Time changed".
 */
export async function editBooking(id: string, patch: Partial<BookingFields>, opts: { edited?: string[] } = {}): Promise<Booking> {
  const current = await getBooking(id, { includeArchived: true });
  if (!current) throw new AthenaInputError(`Booking ${id} not found`, 404);
  checkBookingText(patch);
  const f = { ...bookingFields(current), ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) } as BookingFields;
  const kind = oneOf(f.kind, BOOKING_KINDS, "kind")!;
  const status = oneOf(f.status, BOOKING_STATUSES, "status")!;
  const title = clean(f.title);
  if (!title) throw new AthenaInputError("A booking needs a name");
  const startTz = clean(f.start_tz);
  if (!isValidTimeZone(startTz)) throw new AthenaInputError(`Unknown time zone '${f.start_tz}': use an IANA zone like Europe/Lisbon`);
  const endTz = clean(f.end_tz) || startTz;
  if (!isValidTimeZone(endTz)) throw new AthenaInputError(`Unknown time zone '${f.end_tz}': use an IANA zone like Europe/Lisbon`);
  if (!clean(f.start_local)) throw new AthenaInputError("A booking needs a start day");
  const start = parseLocal(f.start_local, startTz, "start");
  const end = clean(f.end_local) ? parseLocal(f.end_local, endTz, "end") : null;
  if (end && end.date < start.date) throw new AthenaInputError("It ends before it starts. Check the end day");
  if (end?.at && start.at && end.at.getTime() < start.at.getTime()) throw new AthenaInputError("It ends before it starts. Check the end time and its time zone");
  const ref = normaliseReference(f.reference);
  // What the owner changed stays theirs: later emails leave those fields alone (an Undo puts back exactly what was).
  const was = bookingFields(current);
  const changed = (Object.keys(was) as Array<keyof BookingFields>).filter((k) => k in patch && clean(String(f[k] ?? "")) !== clean(String(was[k] ?? "")));
  const edited = opts.edited ?? [...new Set([...current.owner_edited, ...changed])];
  const s = await sealer();
  await q(
    `UPDATE trip_bookings SET kind = $2, status = $3, title = $4, provider = $5, reference = $6, reference_bidx = $7, segment = $8,
       start_date = $9::date, starts_at = $10::timestamptz, start_tz = $11, start_place = $12, start_city = $13,
       end_date = $14::date, ends_at = $15::timestamptz, end_tz = $16, end_place = $17, end_city = $18,
       seat = $19, details = $20, owner_edited = $21::text[],
       cancelled_at = CASE WHEN $3 = 'cancelled' THEN cancelled_at END,
       cancel_email_link = CASE WHEN $3 = 'cancelled' THEN cancel_email_link ELSE '' END,
       updated_at = now()
     WHERE id = $1`,
    [
      id,
      kind,
      status,
      s.text(title),
      s.text(clean(f.provider)),
      s.text(clean(f.reference)),
      ref ? s.index("booking", ref) : null,
      s.text(clean(f.segment)),
      start.date,
      start.at?.toISOString() ?? null,
      s.text(startTz),
      s.text(clean(f.start_place)),
      s.text(clean(f.start_city)),
      end?.date ?? null,
      end?.at?.toISOString() ?? null,
      s.text(end ? endTz : ""),
      s.text(clean(f.end_place)),
      s.text(clean(f.end_city)),
      s.text(clean(f.seat)),
      s.text(clean(f.details)),
      edited,
    ],
  );
  await refreshTripDates(current.trip_id);
  return (await getBooking(id, { includeArchived: true }))!;
}

/** An order as the owner edits it. Never a price. */
export interface PurchaseFields {
  retailer: string;
  items: string[];
  order_number: string;
  ordered_on: string | null;
  expected_on: string | null;
  status: PurchaseStatus;
  carrier: string;
  tracking_number: string;
  tracking_url: string;
}

export function purchaseFields(p: Purchase): PurchaseFields {
  return {
    retailer: p.retailer,
    items: p.items,
    order_number: p.order_number,
    ordered_on: p.ordered_on,
    expected_on: p.expected_on,
    status: p.status,
    carrier: p.carrier,
    tracking_number: p.tracking_number,
    tracking_url: p.tracking_url,
  };
}

/** Checks what the owner typed and gives it back tidied. */
function ownedPurchase(f: PurchaseFields): PurchaseFields {
  const retailer = owned(f.retailer, 120, "The shop's name")!;
  if (!retailer) throw new AthenaInputError("An order needs the shop it's from");
  const items = (f.items ?? []).map((i) => owned(i, 200, "An item's name")!).filter(Boolean);
  if (items.length > 30) throw new AthenaInputError("30 items at most");
  const link = owned(f.tracking_url, 500, "The tracking link")!;
  if (link && !/^https?:\/\//i.test(link) && !/^[\w-]+(\.[\w-]+)+(\/|$)/.test(link)) throw new AthenaInputError("The tracking link should be a web address, starting https://");
  const ordered = localDate(f.ordered_on, "ordered day") ?? null;
  const expected = localDate(f.expected_on, "expected day") ?? null;
  return {
    retailer,
    items,
    order_number: owned(f.order_number, 80, "The order number")!,
    ordered_on: ordered,
    expected_on: expected,
    status: oneOf(f.status, PURCHASE_STATUSES, "status")!,
    carrier: owned(f.carrier, 80, "The carrier")!,
    tracking_number: owned(f.tracking_number, 80, "The tracking number")!,
    tracking_url: link && !/^https?:\/\//i.test(link) ? `https://${link}` : link,
  };
}

/**
 * An order the owner adds: a shop, what's in it and when it's due. Its order number may come later, or never.
 * If an email already brought in the same order (same shop and order number), the two become one: what the
 * owner gave replaces the email's and stays theirs. `before` is then what it was, for an Undo.
 */
export async function createPurchase(
  input: Partial<PurchaseFields> & { retailer: string; provenance?: Provenance | null },
): Promise<{ purchase: Purchase; before: { fields: PurchaseFields; edited: string[] } | null }> {
  const order = normaliseReference(input.order_number ?? "");
  const match = order ? (await findPurchase({ order_number: input.order_number, retailer: clean(input.retailer), at: new Date() })).found : null;
  if (match && !match.archived && match.source !== MANUAL) {
    const current = (await getPurchase(match.id))!;
    const given = Object.fromEntries(
      Object.entries(input).filter(([k, v]) => k in purchaseFields(current) && v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && !v.length)),
    ) as Partial<PurchaseFields>;
    // The form's "Ordered" doesn't take back a delivery the email already knows about.
    if (given.status && !isForward(current.status, given.status)) delete given.status;
    const before = { fields: purchaseFields(current), edited: current.owner_edited };
    return { purchase: await editPurchase(match.id, given, { detail: "Added by you" }), before };
  }
  return { purchase: await addPurchase({ provenance: provenanceIn("manual"), ...input }), before: null };
}

async function addPurchase(input: Partial<PurchaseFields> & { retailer: string; provenance?: Provenance | null }): Promise<Purchase> {
  const f = ownedPurchase({
    retailer: input.retailer,
    items: input.items ?? [],
    order_number: input.order_number ?? "",
    ordered_on: input.ordered_on ?? null,
    expected_on: input.expected_on ?? null,
    status: input.status ?? "ordered",
    carrier: input.carrier ?? "",
    tracking_number: input.tracking_number ?? "",
    tracking_url: input.tracking_url ?? "",
  });
  const order = normaliseReference(f.order_number);
  const tracking = normaliseReference(f.tracking_number);
  const now = new Date();
  const s = await sealer();
  const [row] = await q<{ id: string }>(
    `INSERT INTO purchases (retailer, items, order_number, order_bidx, ordered_on, status, status_at, expected_on, delivered_at,
       carrier, tracking_number, tracking_bidx, tracking_url, source, source_id, connector_id, via)
     VALUES ($1, $2::text[], $3, $4, $5::date, $6, $7::timestamptz, $8::date, $9::timestamptz, $10, $11, $12, $13, $14, $15, $16, $17)
     RETURNING id`,
    [
      s.text(f.retailer),
      s.list(f.items),
      s.text(f.order_number),
      order ? s.index("order", order) : null,
      f.ordered_on ?? (f.status === "ordered" ? zonedParts(now, await getOwnerTimeZone()).date : null),
      f.status,
      now.toISOString(),
      f.expected_on,
      f.status === "delivered" ? now.toISOString() : null,
      s.text(f.carrier),
      s.text(f.tracking_number),
      tracking ? s.index("tracking", tracking) : null,
      s.text(f.tracking_url),
      MANUAL,
      ...provenanceValues(input.provenance),
    ],
  );
  await addUpdate(row.id, f.status, now, { status: f.status, detail: "Added by you" }, s);
  return (await getPurchase(row.id, { includeArchived: true }))!;
}

/**
 * The owner changing an order, any order (email ones too): what they give
 * replaces what's there and "" clears it. A new status joins the timeline.
 */
export async function editPurchase(id: string, patch: Partial<PurchaseFields>, opts: { detail?: string; edited?: string[] } = {}): Promise<Purchase> {
  const current = await getPurchase(id, { includeArchived: true });
  if (!current) throw new AthenaInputError(`Purchase ${id} not found`, 404);
  const f = ownedPurchase({ ...purchaseFields(current), ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) } as PurchaseFields);
  const moved = f.status !== current.status;
  // What the owner changed stays theirs: later emails leave those fields alone (an Undo puts back exactly what was).
  const was = purchaseFields(current);
  const same = (a: unknown, b: unknown) => JSON.stringify(a ?? "") === JSON.stringify(b ?? "");
  const changed = (Object.keys(was) as Array<keyof PurchaseFields>).filter((k) => k in patch && !same(f[k], was[k]));
  const edited = opts.edited ?? [...new Set([...current.owner_edited, ...changed])];
  const now = new Date();
  const order = normaliseReference(f.order_number);
  const tracking = normaliseReference(f.tracking_number);
  const s = await sealer();
  await q(
    `UPDATE purchases SET retailer = $2, items = $3::text[], order_number = $4, order_bidx = $5, ordered_on = $6::date, expected_on = $7::date,
       carrier = $8, tracking_number = $9, tracking_bidx = $10, tracking_url = $11,
       status = $12,
       status_at = CASE WHEN $13::boolean THEN $14::timestamptz ELSE status_at END,
       delivered_at = CASE WHEN $13::boolean THEN (CASE WHEN $12 = 'delivered' THEN $14::timestamptz ELSE NULL END) ELSE delivered_at END,
       owner_edited = $15::text[], updated_at = now()
     WHERE id = $1`,
    [
      id,
      s.text(f.retailer),
      s.list(f.items),
      s.text(f.order_number),
      order ? s.index("order", order) : null,
      f.ordered_on,
      f.expected_on,
      s.text(f.carrier),
      s.text(f.tracking_number),
      tracking ? s.index("tracking", tracking) : null,
      s.text(f.tracking_url),
      f.status,
      moved,
      now.toISOString(),
      edited,
    ],
  );
  if (moved) await addUpdate(id, f.status, now, { status: f.status, detail: opts.detail ?? "Marked by you" }, s);
  return (await getPurchase(id, { includeArchived: true }))!;
}
