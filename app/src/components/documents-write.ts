/**
 * "Let Athena create pages" (or docs) on an account that provides `documents` (lib/capabilities/documents.ts): Off,
 * Ask me first or Allow (write-policy.ts), worded from the source's manifest. A source that needs a parent page
 * (needsParent) is Off until the owner picks one, and leaving Off picks it. One that doesn't is on while connected,
 * so the control only stores the choice. Athena changes only what it made (documents-rules.ts).
 */
import "../styles/documents.css";
import { h } from "../lib/dom";
import { icons } from "./icons";
import { brandLogo } from "./brand-logo";
import { openSheet } from "./sheet";
import { showToast } from "./toast";
import { loadNotionWrite, saveNotionParent, searchNotionPages, type NotionWrite } from "../db/documents";
import { policyControl, shownPolicy } from "./write-policy";
import { SOURCE_MANIFESTS } from "../../../sources/index";
import type { WritePolicies } from "../../../lib/capabilities/writes";
import type { DocumentsInfo } from "../../../lib/capabilities/documents";

type Group = (title: string, ...children: Array<HTMLElement | null>) => HTMLElement;

/** What the panel says about a source: its name and what it calls the things Athena makes. */
interface Words {
  provider: string;
  label: string;
  noun: DocumentsInfo["noun"];
  info: DocumentsInfo;
}

function wordsFor(provider: string): Words | null {
  const m = SOURCE_MANIFESTS.find((s) => s.id === provider);
  const info = m?.capabilities.documents as DocumentsInfo | undefined;
  return m && info ? { provider, label: m.label, noun: info.noun, info } : null;
}

/** Pick the page new ones go under. Resolves null when the sheet is closed. */
export function pickParent(connectorId: string, w: Pick<Words, "provider" | "label">): Promise<{ id: string; title: string } | null> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v: { id: string; title: string } | null) => {
      if (done) return;
      done = true;
      resolve(v);
    };
    const search = h("input", { class: "tpl-input", type: "search", placeholder: `Search your ${w.label} pages`, "aria-label": `Search your ${w.label} pages`, autocomplete: "off" }) as HTMLInputElement;
    const list = h("ul", { class: "tpl__choices", role: "list", "aria-live": "polite" });
    const body = h(
      "div",
      { class: "nw__picker" },
      h("p", { class: "tpl__lede" }, `New pages go inside the one you pick. Athena can only see pages you've shared with it in ${w.label}.`),
      search,
      list
    );
    const sheet = openSheet({ label: "Pick a parent page", title: "Where should pages go?", body, onClose: () => finish(null) });
    (sheet.dialog.querySelector(".sheet__scroll") as HTMLElement).replaceChildren(body);
    let seq = 0;
    const paint = async () => {
      const mine = ++seq;
      list.replaceChildren(h("li", { class: "tpl__loading" }, h("span", { class: "doc-spin", "aria-hidden": "true" })));
      try {
        const pages = await searchNotionPages(connectorId, search.value);
        if (mine !== seq) return;
        list.replaceChildren(
          ...(pages.length
            ? pages.map((p) => {
                const b = h("button", { class: "tpl-choice", type: "button" }, brandLogo(w.provider, "sm"), h("span", { class: "tpl-choice__text" }, h("span", { class: "tpl-choice__title" }, p.title)));
                b.addEventListener("click", () => {
                  finish({ id: p.id, title: p.title });
                  sheet.close();
                });
                return h("li", {}, b);
              })
            : [h("li", { class: "tpl__empty" }, search.value ? "No pages by that name." : "No pages shared with Athena yet.")])
        );
      } catch (error) {
        if (mine === seq) list.replaceChildren(h("li", { class: "tpl__empty" }, error instanceof Error ? error.message : `Couldn't search ${w.label}`));
      }
    };
    let t: ReturnType<typeof setTimeout>;
    search.addEventListener("input", () => {
      clearTimeout(t);
      t = setTimeout(() => void paint(), 250);
    });
    void paint();
  });
}

/** The account page's group for `documents`: Off, Ask me first or Allow (write-policy.ts). */
export function documentsWriteGroup(c: { id: string; provider: string }, group: Group, stored?: WritePolicies): HTMLElement | null {
  const w = wordsFor(c.provider);
  if (!w) return null;
  const connectorId = c.id;
  const nouns = `${w.noun}s`;
  const title = `Let Athena create ${nouns}`;
  const wrap = h("div", {});
  const parentRow = h("div", { class: "nw__parent", hidden: true });
  const hint = h("p", { class: "form__hint" });
  const needsParent = !!w.info.needsParent;
  // Without a parent to pick, the write is on while the account is connected: the stored choice is all there is.
  let state: NotionWrite = { enabled: !needsParent, parent: null };

  const paint = () => {
    control.set(shownPolicy(state.enabled, stored, "documents"));
    parentRow.hidden = !state.parent;
    if (state.parent) {
      const change = h("button", { class: "btn btn--ghost btn--sm", type: "button" }, "Change");
      change.addEventListener("click", () => void choose());
      parentRow.replaceChildren(brandLogo(c.provider, "sm"), h("span", { class: "nw__parent-title" }, state.parent.title, h("small", {}, `New ${nouns} go here`)), change);
    }
    // Without a parent, "What Athena uses it for" above already says what it can change.
    hint.textContent = !needsParent
      ? ""
      : state.enabled
        ? `Athena only makes new pages under this one, and changes only pages it made. It never edits, moves or deletes your own pages.`
        : `${w.label} will say Athena can edit the pages you share. It only ever makes new ones, under a page you pick.`;
    hint.hidden = !hint.textContent;
  };

  async function choose(): Promise<boolean> {
    const parent = await pickParent(connectorId, w!);
    if (!parent) return false;
    state = await saveNotionParent(connectorId, parent);
    showToast(`New ${nouns} go under ${parent.title}`, { icon: "check" });
    paint();
    return true;
  }

  const offToast = `Athena won't make ${nouns} in ${w.label} now`;
  const control = policyControl({
    connectorId,
    cap: "documents",
    label: title,
    current: "off",
    allowMeans: `Allow makes the ${w.noun} as soon as you send a note from Ask. Undo moves it out of the way.`,
    async turn(on) {
      if (!needsParent) {
        showToast(on ? said(stored?.documents ?? "ask") : offToast, { icon: "check" });
        paint();
        return;
      }
      if (on) {
        // Closing the picker leaves it Off: the setting goes back with it.
        if (!(await choose())) throw new Error("No page picked, so it's still Off");
        return;
      }
      state = await saveNotionParent(connectorId, null);
      showToast(offToast, { icon: "check" });
      paint();
    },
    said: (p) => said(p),
    done: async () => undefined,
    // Kept for the next paint, so the page needn't reload.
    saved: (p) => void (stored = { ...stored, documents: p }),
  });

  function said(p: string): string {
    return p === "allow" ? `Notes you send become ${nouns} without asking` : `Athena asks before making each ${w!.noun}`;
  }

  wrap.append(
    group(
      `${w.noun[0].toUpperCase()}${nouns.slice(1)}`,
      h(
        "div",
        { class: "card card--flush list" },
        h(
          "div",
          { class: "row tool-row" },
          h("span", { class: "tile tile--sm" }, icons.pen()),
          h("span", { class: "row__body" }, h("span", { class: "row__title" }, title), h("span", { class: "row__meta" }, needsParent ? `Notes you send go under a page you pick` : `Notes you send go ${w.info.where}`))
        ),
        control.el
      ),
      parentRow,
      hint
    )
  );
  paint();
  if (needsParent)
    void loadNotionWrite(connectorId).then((s) => {
      state = s;
      paint();
    }, () => undefined);
  return wrap;
}
