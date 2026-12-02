/**
 * What the file imports share: CSV rows and the dates written in them. Pure, with no imports, so the app and the
 * server read files the same way.
 */

export type DateOrder = "dmy" | "mdy" | "ymd";

/** RFC 4180: quoted fields, doubled quotes, line breaks inside quotes, CRLF, a BOM. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
      continue;
    }
    if (c === '"' && field === "") quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ""));
}

export interface RawDate {
  a: number;
  b: number;
  y: number;
  /** Year first (2024/03/14, 2024. 3. 14.). */
  ymd: boolean;
  /** Dots or dashes: always day first when the year is last. */
  dayFirst: boolean;
}

export function splitDate(raw: string): RawDate | null {
  const s = raw.trim().replace(/\.$/, "");
  let m = /^(\d{4})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{1,2})$/.exec(s);
  if (m) return { y: Number(m[1]), a: Number(m[3]), b: Number(m[2]), ymd: true, dayFirst: true };
  m = /^(\d{1,2})\s*([/.-])\s*(\d{1,2})\s*[/.-]\s*(\d{2}|\d{4})$/.exec(s);
  if (!m) return null;
  const y = m[4].length === 2 ? 2000 + Number(m[4]) : Number(m[4]);
  return { a: Number(m[1]), b: Number(m[3]), y, ymd: false, dayFirst: m[2] !== "/" };
}

function isoDay(y: number, mo: number, d: number): string | null {
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d || y < 2000) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** One date, read in the given order; null when it isn't a real date. */
export function readDate(raw: string, order: DateOrder): string | null {
  const d = splitDate(raw);
  if (!d) return null;
  if (d.ymd) return isoDay(d.y, d.b, d.a);
  if (d.dayFirst || order !== "mdy") return isoDay(d.y, d.b, d.a);
  return isoDay(d.y, d.a, d.b);
}
