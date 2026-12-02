/**
 * Off, Ask me first or Allow for one of an account's writes (lib/capabilities/writes.ts): a segmented control under
 * the write's row on the account page (connector-detail.ts, documents-write.ts), with the line saying what Allow does.
 *
 * Leaving Off turns the write's switch on through the code it always used (a scope, Athena's marker, a parent page),
 * so the provider's permission is still asked for only then; going back to Off turns it off. The setting itself is
 * saved first (PUT /api/connectors/:id/write-policy), so a sign-in that follows comes back to it.
 */
import { h } from "../lib/dom";
import { setWritePolicy } from "../db/api";
import { POLICY_LABEL, policyOf, WRITE_CAPABILITIES, WRITE_POLICIES, type WriteCapabilityId, type WritePolicies, type WritePolicy } from "../../../lib/capabilities/writes";
import { showToast } from "./toast";

let seq = 0;

/** The setting the page shows: the switch, then what the owner picked. */
export const shownPolicy = (on: boolean, stored: WritePolicies | undefined, cap: WriteCapabilityId): WritePolicy => policyOf(on, stored, cap);

export interface PolicyControl {
  /** The control and the line under it (what Allow does), to go under the write's row, inside its card. */
  el: HTMLElement;
  set(p: WritePolicy): void;
}

/**
 * `turn(on)` flips the write's switch when the choice crosses Off. It may leave the page (a sign-in) or reload it;
 * a throw puts the old choice back. `said` is the toast for a change that stays on the page.
 */
export function policyControl(opts: {
  connectorId: string;
  cap: WriteCapabilityId;
  /** What the control is for, for screen readers: the row's title. */
  label: string;
  current: WritePolicy;
  /** The line under the control, when the write's own (WRITE_CAPABILITIES) needs the source's words. */
  allowMeans?: string;
  turn(on: boolean): Promise<void>;
  said(p: WritePolicy): string;
  done(): Promise<void>;
  /** The choice was saved (before any switch flips). */
  saved?(p: WritePolicy): void;
}): PolicyControl {
  const id = `wp-${++seq}`;
  let current = opts.current;
  const group = h("div", { class: "seg wp__seg", role: "radiogroup", "aria-label": opts.label, id });
  const items = WRITE_POLICIES.map((p) => {
    const b = h("button", { class: "seg__item", type: "button", role: "radio", "data-policy": p }, POLICY_LABEL[p]) as HTMLButtonElement;
    b.addEventListener("click", () => void pick(p));
    return b;
  });
  group.append(...items);

  const paint = () => {
    for (const b of items) {
      const on = b.dataset.policy === current;
      b.setAttribute("aria-checked", String(on));
      // One tab stop for the group; arrows move inside it.
      b.tabIndex = on ? 0 : -1;
    }
  };

  group.addEventListener("keydown", (e) => {
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = items[(at + step + items.length) % items.length];
    next.focus();
    void pick(next.dataset.policy as WritePolicy);
  });

  let busy = false;
  async function pick(next: WritePolicy): Promise<void> {
    if (busy || next === current) return;
    const prev = current;
    busy = true;
    current = next;
    paint();
    group.setAttribute("aria-busy", "true");
    try {
      await setWritePolicy(opts.connectorId, opts.cap, next);
      opts.saved?.(next);
      if ((prev === "off") !== (next === "off")) await opts.turn(next !== "off");
      else {
        showToast(opts.said(next), { icon: "check" });
        await opts.done();
      }
    } catch (err) {
      current = prev;
      paint();
      showToast(err instanceof Error && err.message ? err.message : "Couldn't change that", { icon: "close", timeoutMs: 6000 });
    } finally {
      busy = false;
      group.removeAttribute("aria-busy");
    }
  }

  paint();
  const line = h("p", { class: "wp__line", id: `${id}-line` }, opts.allowMeans ?? WRITE_CAPABILITIES[opts.cap].allowMeans);
  group.setAttribute("aria-describedby", line.id);
  return {
    el: h("div", { class: "wp" }, group, line),
    set(p) {
      current = p;
      paint();
    },
  };
}
