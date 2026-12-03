/**
 * Where things came from, on screen (db/provenance.ts):
 *  - whatCameFrom(): a source's or an account's "What came from here": a sentence of counts, a chip per kind that
 *    filters the list below it, and the newest items, a page at a time. Hidden while there's nothing to show.
 *  - provenanceLine(): the quiet line on an item's sheet, "From Monzo · synced", with the source's mark small.
 *    Nothing at all when where it came from isn't known.
 */
import "../styles/provenance.css";
import { h } from "../lib/dom";
import { icons, type IconName } from "./icons";
import { brandLogo } from "./brand-logo";
import { calendarDate, relativeTime } from "../lib/format";
import { openAppLink } from "../lib/app-links";
import { itemProvenance, provenanceOf, type ProvenanceItem, type ProvenanceOf, type ProvenanceSummary } from "../db/provenance";
import { countsSentence, provenanceKind, provenanceText, sortCounts } from "#lib/provenance-words";

const KIND_ICON: Record<string, IconName> = {
  note: "note",
  event: "calendar",
  todo: "check",
  watch: "film",
  purchase: "parcel",
  trip: "suitcase",
  booking: "ticket",
  saved: "bookmark",
  day: "week",
  person: "person",
  organisation: "building",
  project: "project",
  asset: "idCard",
};

/** Kinds that list as items (the rest are only counted: days of health data, measurements). */
const listed = (kind: string) => kind in KIND_ICON;

let seq = 0;

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Open an item where the app keeps it. Null when it has nowhere to open. A sheet of its own (an order, a trip, a
 * to-do…) opens through lib/open-item, as Ask's receipts do; notes, events, people and the rest go to the app's openLink.
 */
function opener(i: ProvenanceItem): (() => void) | null {
  const open = provenanceKind(i.kind)?.open;
  if (open)
    return () =>
      void import("../lib/open-item").then(async (m) => {
        if (!(await m.openItem({ kind: open, id: i.id }))) openAppLink(open, i.id);
      });
  if (i.kind === "day" && i.day) return () => (location.hash = `#/days/${i.day}`);
  return null;
}

function itemRow(i: ProvenanceItem): HTMLElement {
  const k = provenanceKind(i.kind);
  // An event or a day says its own date; anything else, when it came in.
  // Arrival is never later than now, whatever a source's clock said.
  const when = i.day && (i.kind === "event" || i.kind === "day") ? calendarDate(i.day) : relativeTime(new Date(Math.min(Date.parse(i.at), Date.now())).toISOString());
  const body = [
    h("span", { class: "tile tile--sm", "aria-hidden": "true" }, icons[KIND_ICON[i.kind] ?? "note"]()),
    h("span", { class: "row__body" }, h("span", { class: "row__title" }, i.title || "Untitled"), h("span", { class: "row__meta" }, [k ? cap(k.one) : "", when].filter(Boolean).join(" · "))),
  ];
  const go = opener(i);
  if (!go) return h("div", { class: "row prov__row" }, ...body);
  const b = h("button", { class: "row prov__row", type: "button" }, ...body, h("span", { class: "row__chevron", "aria-hidden": "true" }, icons.chevronRight()));
  b.addEventListener("click", go);
  return b;
}

/**
 * A source's or an account's "What came from here". `name` is what the page calls it ("Gmail", "Work Gmail"). The
 * section stays hidden until something's there; a failed load leaves it hidden too, as the rest of the page works.
 */
export function whatCameFrom(of: ProvenanceOf, name: string): HTMLElement {
  const lede = h("p", { class: "prov__lede" });
  const chips = h("div", { class: "chip-row prov__chips", role: "group", "aria-label": "Show" });
  const list = h("div", { class: "card card--flush list prov__list", "aria-live": "polite" });
  const more = h("button", { class: "btn btn--ghost btn--sm prov__more", type: "button" }, "Show more") as HTMLButtonElement;
  const el = h(
    "section",
    { class: "group prov", hidden: true, "aria-labelledby": `prov-${seq}` },
    h("h3", { class: "group__label", id: `prov-${seq++}` }, "What came from here"),
    lede,
    chips,
    list,
    h("div", { class: "prov__actions" }, more)
  );

  let kind: string | null = null;
  let next: string | null = null;
  /** The newest load wins: a chip tapped twice quickly doesn't paint the first answer last. */
  let asked = 0;

  function paintChips(s: ProvenanceSummary) {
    const kinds = sortCounts(s.counts).filter((c) => listed(c.kind));
    const all = kinds.reduce((n, c) => n + c.count, 0);
    chips.hidden = kinds.length < 2;
    const chip = (k: string | null, text: string, n: number) => {
      const b = h("button", { class: "chip", type: "button", "aria-pressed": String(kind === k) }, text, h("span", { class: "chip__count" }, n.toLocaleString("en-GB")));
      b.addEventListener("click", () => {
        if (kind === k) return;
        kind = k;
        chips.querySelectorAll("button").forEach((c) => c.setAttribute("aria-pressed", String(c === b)));
        void load(false);
      });
      return b;
    };
    chips.replaceChildren(chip(null, "All", all), ...kinds.map((c) => chip(c.kind, cap(provenanceKind(c.kind)?.many ?? c.kind), c.count)));
  }

  async function load(append: boolean) {
    const n = ++asked;
    more.disabled = true;
    if (!append) list.setAttribute("aria-busy", "true");
    try {
      const s = await provenanceOf(of, { kind, before: append ? next : null, limit: 6 });
      if (n !== asked) return;
      if (!append && kind === null) {
        if (!s.total) return;
        lede.textContent = `${name} brought in ${countsSentence(s.counts)}.`;
        paintChips(s);
        el.hidden = false;
      }
      const rows = s.items.filter((i) => listed(i.kind)).map(itemRow);
      if (append) list.append(...rows);
      else list.replaceChildren(...rows);
      list.hidden = !list.childElementCount;
      next = s.next;
      more.hidden = !next;
    } catch {
      // The page works without it; a chip or Show more can try again.
    } finally {
      if (n === asked) {
        more.disabled = false;
        list.removeAttribute("aria-busy");
      }
    }
  }
  more.addEventListener("click", () => void load(true));
  void load(false);
  return el;
}

/**
 * The quiet line on an item's sheet: "From Monzo · synced", "Added by hand". Hidden, and stays so, when where it
 * came from isn't known.
 */
export function provenanceLine(kind: string, id: string | null | undefined, opts: { /** It's showing: an older "From …" beside it can step aside. */ shown?: (text: string) => void } = {}): HTMLElement {
  const el = h("p", { class: "prov-line", hidden: true });
  if (!id || id.startsWith("local-") || !provenanceKind(kind)) return el;
  void itemProvenance(kind, id)
    .then((p) => {
      const text = provenanceText(p);
      if (!p || !text) return;
      const mark = p.account?.provider ?? p.source?.id;
      el.replaceChildren(...(mark ? [brandLogo(mark, "sm")] : []), h("span", {}, text));
      el.hidden = false;
      opts.shown?.(text);
    })
    .catch(() => undefined);
  return el;
}

/** The line's words alone, for a sheet that already has a "From …" of its own to put them in. */
export async function provenanceWords(kind: string, id: string): Promise<string | null> {
  if (id.startsWith("local-") || !provenanceKind(kind)) return null;
  return provenanceText(await itemProvenance(kind, id).catch(() => null));
}
