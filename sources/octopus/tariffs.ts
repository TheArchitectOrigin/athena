// Octopus's tariff codes and rate rows, read into lib/tariff.ts's agreements (./adapter.ts tariff()).
import { sec, type Rate } from "../../lib/tariff";

/** "E-1R-AGILE-FLEX-22-11-25-C" → "AGILE-FLEX-22-11-25". */
export function productOf(tariff: string): string {
  return tariff.replace(/^[EG]-\dR-/, "").replace(/-[A-P]$/, "");
}

export const isTwoRate = (tariff: string): boolean => /^E-2R-/.test(tariff);

/** Octopus's rate rows → Rates, oldest first. Where a price is listed for both, direct debit wins (Athena can't tell how the owner pays; most pay that way). */
export function ratesOf(rows: Array<{ value_inc_vat?: number; valid_from?: string; valid_to?: string | null; payment_method?: string | null }>): Rate[] {
  const ok = rows.filter((r) => typeof r.value_inc_vat === "number" && r.valid_from && Number.isFinite(Date.parse(r.valid_from)));
  const dd = ok.some((r) => r.payment_method === "DIRECT_DEBIT");
  const kept = ok.filter((r) => !dd || !r.payment_method || r.payment_method === "DIRECT_DEBIT");
  const seen = new Set<number>();
  const out: Rate[] = [];
  for (const r of kept.sort((a, b) => sec(a.valid_from) - sec(b.valid_from))) {
    const from = sec(r.valid_from);
    if (seen.has(from)) continue;
    seen.add(from);
    out.push([from, sec(r.valid_to), Math.round(r.value_inc_vat! * 10000) / 10000]);
  }
  return out;
}
