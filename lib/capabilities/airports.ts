/**
 * Airports and airlines for the flights capability: a booking's place to its airport, a flight number in a title, and
 * the callsign a flight flies under. The tables are the manifests' `airports` (sources/general/airports.ts), read the
 * way receipts and embeds are; the first to list a code keeps it. Pure (no Node or DOM), so the server and the app
 * read the same table.
 */
import { SOURCE_MANIFESTS } from "../../sources/index";

export interface Airport {
  iata: string;
  icao: string;
  /** "Heathrow", as the strip says it. */
  name: string;
  city: string;
  lat: number;
  lon: number;
}

const AIRPORTS: Airport[] = [];
const BY_IATA = new Map<string, Airport>();
const BY_ICAO = new Map<string, Airport>();
/** Every name and alias, normalised, to its airport. */
const BY_NAME = new Map<string, Airport>();
/** A city with one airport (or one main one: the first listed), to it. */
const BY_CITY = new Map<string, Airport>();

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\b(international|intl|airport|aeroporto|aeropuerto|aeroport|flughafen|terminal|t\d)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const AIRLINE_ICAO: Record<string, string> = {};
let read = false;

/** The manifests' tables, indexed on first use (the registry may still be loading when this module is). */
function index(): void {
  if (read) return;
  read = true;
  for (const m of SOURCE_MANIFESTS) {
    if (!m.airports) continue;
    for (const [iata, icao] of Object.entries(m.airports.airlines)) AIRLINE_ICAO[iata] ??= icao;
    for (const row of m.airports.table.split("\n")) {
      const [head, name, city, ...aliases] = row.split("|");
      const [iata, icao, lat, lon] = head.trim().split(/\s+/);
      if (BY_IATA.has(iata)) continue;
      const a: Airport = { iata, icao, name, city, lat: Number(lat), lon: Number(lon) };
      AIRPORTS.push(a);
      BY_IATA.set(iata, a);
      BY_ICAO.set(icao, a);
      for (const n of [name, ...aliases].filter(Boolean)) if (!BY_NAME.has(norm(n))) BY_NAME.set(norm(n), a);
      // Heathrow is London's main airport; Belfast International, Belfast's.
      if (!BY_CITY.has(norm(city))) BY_CITY.set(norm(city), a);
    }
  }
}

export const airportByIata = (code: string): Airport | null => (index(), BY_IATA.get(code.trim().toUpperCase()) ?? null);
export const airportByIcao = (code: string): Airport | null => (index(), BY_ICAO.get(code.trim().toUpperCase()) ?? null);

/**
 * The airport a booking's place (then city) names, or null. Tries, in order:
 * a code in brackets or on its own ("(LIS)", "LHR", "EGLL"), the whole name
 * ("Heathrow T5", "Lisbon Airport T1"), then the city ("Lisbon").
 */
export function airportFor(place: string | null | undefined, city?: string | null): Airport | null {
  index();
  for (const raw of [place, city]) {
    if (!raw?.trim()) continue;
    const bracket = /[([]\s*([A-Z]{3,4})\s*[)\]]/.exec(raw)?.[1];
    if (bracket) {
      const hit = bracket.length === 3 ? airportByIata(bracket) : airportByIcao(bracket);
      if (hit) return hit;
    }
    const bare = raw.trim();
    if (/^[A-Z]{3}$/.test(bare) && airportByIata(bare)) return airportByIata(bare);
    if (/^[A-Z]{4}$/.test(bare) && airportByIcao(bare)) return airportByIcao(bare);
    const key = norm(raw);
    if (!key) continue;
    const named = BY_NAME.get(key) ?? BY_CITY.get(key);
    if (named) return named;
    // "London Heathrow Terminal 5 (Departures)": the first known name inside it.
    for (const [n, a] of BY_NAME) if (n.length > 3 && ` ${key} `.includes(` ${n} `)) return a;
  }
  return null;
}

/** The terminal a booking's place names: "Heathrow T5" → "5", "Lisbon Airport Terminal 1" → "1". */
export function terminalIn(place: string | null | undefined): string | null {
  const m = /\b(?:T|Terminal\s*)(\d{1,2}[A-Z]?|North|South)\b/i.exec(place ?? "");
  return m ? m[1].replace(/^(north|south)$/i, (s) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase()) : null;
}

// ---------- airlines ----------

export interface FlightNumber {
  /** "BA" */
  airline: string;
  /** "432" (leading zeros dropped, a letter suffix kept) */
  number: string;
  /** "BA 432", as the strip says it. */
  label: string;
  /** "BA432", as schedule APIs take it. */
  compact: string;
}

const FLIGHT = /\b([A-Z]{2}|[A-Z]\d|\d[A-Z])\s?-?(\d{1,4}[A-Z]?)\b/;

/** The flight number in a booking's title (then its details): "BA 432", "Flight EZY8001" (ICAO), "U2 8001". Null when there's none. */
export function flightNumberIn(...texts: Array<string | null | undefined>): FlightNumber | null {
  index();
  for (const t of texts) {
    const text = (t ?? "").toUpperCase();
    // An ICAO designator written out ("BAW432", "EZY8001"): back to IATA.
    const icao = /\b([A-Z]{3})\s?(\d{1,4}[A-Z]?)\b/.exec(text);
    if (icao) {
      const iata = Object.entries(AIRLINE_ICAO).find(([, v]) => v === icao[1])?.[0];
      if (iata) return make(iata, icao[2]);
    }
    const m = FLIGHT.exec(text);
    if (m && !/^\d+$/.test(m[1])) return make(m[1], m[2]);
  }
  return null;
}

function make(airline: string, raw: string): FlightNumber {
  const number = raw.replace(/^0+(?=\d)/, "");
  return { airline, number, label: `${airline} ${number}`, compact: `${airline}${number}` };
}

/** "BAW432", the callsign a flight flies under, or null for an airline not in the table. */
export function callsignFor(f: FlightNumber): string | null {
  index();
  const icao = AIRLINE_ICAO[f.airline];
  return icao ? `${icao}${f.number}` : null;
}

/** For tests. */
export const AIRPORT_COUNT = (): number => (index(), AIRPORTS.length);
