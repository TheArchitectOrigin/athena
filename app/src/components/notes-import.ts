/**
 * The sheet for imports that bring notes from another app (Obsidian, Apple Notes, Notion). Each format's spec (its
 * steps, which files are notes, how they're read) is in its own folder, sources/<id>/sheet.ts, and opens this sheet
 * from its card in Sources.
 *
 * The same shape as the Days imports (backfill-import.ts, whose styles it shares): steps to get the export, a picker
 * (a zip, files, or a whole folder), what's in it, progress, done. The export is read here, on the device
 * (lib/notes-import.ts and the source's importer.ts), and only the notes go to /api/import/:source, in batches, as the
 * part "notes". When the owner brings pictures, each new note's pictures and files then go to its Files through
 * /api/files, shrunk here first (attachments.ts prepareFile); one shown by several notes is sent once and linked to the
 * rest. Once every note is in, the notes that link to others, or showed a picture that came over, go again as the
 * part "links", so each link finds the note it points at and each picture's place names it. Every request is safe to
 * repeat: a note imported before is never added twice, and a picture keeps one id for the whole run.
 */

import { h } from "../lib/dom";
import { icons } from "./icons";
import { openSheet, type SheetHandle } from "./sheet";
import { setupBlock } from "./setup-steps";
import { ApiError, attachNoteFile, isSampleMode, request, uploadFile } from "../db/api";
import { prepareFile } from "./attachments";
import { runSync } from "../db/sync";
import { importPath, sourceOfFormat } from "../lib/import-target";
import { rememberImport } from "../lib/youtube-import-memo";
import { filesFromZip, isZip, LIMITS } from "../lib/takeout-zip";
import { FileTooBig, TOO_BIG } from "../lib/file-limits";
import { batchNotes, importFileKeys, importLinkKeys, mimeOf, type ExportFile, type ImportedNote, type NotesParse } from "#lib/notes-import";
import { backfillMark } from "./backfill-marks";
import { backfillMemoId, count, n } from "./backfill-import";
import "../styles/youtube-import.css";
import "../styles/goodreads-import.css";
import "../styles/netflix-import.css";
import "../styles/backfill-import.css";

/** One format's sheet: its words and how its files are read (sources/<id>/sheet.ts). */
export interface NotesSpec {
  /** The app, as Sources names it. */
  name: string;
  title: string;
  /** For the file picker. */
  accept: string;
  /** Which files in an export are notes, to read. Everything else is only counted. */
  notes: RegExp;
  /** Zips inside the export to open too (Notion's parts). */
  nested?: RegExp;
  /** Offers "Choose a folder" beside the file picker (a vault). */
  folder?: true;
  /** What the steps end with. */
  file: string;
  lede: string;
  steps: Array<{ title: string; sub: string }>;
  /** What leaves the device. */
  privacy: string;
  wrong: string;
  empty: string;
  parse: (files: ExportFile[]) => NotesParse;
}

interface NotesResult {
  created: number;
  archived: number;
  kept: number;
  folders_made: number;
  folders_full: number;
  keys: string[];
  ids: Record<string, string>;
}

interface LinksResult {
  linked: number;
  changed: number;
}

interface Totals {
  created: number;
  archived: number;
  kept: number;
  folders_made: number;
  folders_full: number;
  linked: number;
  changed: number;
  /** Pictures and files added to notes, and ones that couldn't be. */
  files_added: number;
  files_failed: number;
}

const ZERO: Totals = { created: 0, archived: 0, kept: 0, folders_made: 0, folders_full: 0, linked: 0, changed: 0, files_added: 0, files_failed: 0 };

/** Where an import has got to, kept when it stops so Carry on picks up there. */
interface Run {
  totals: Totals;
  /** Notes this run made, by key, with their ids. */
  ids: Map<string, string>;
  /** Notes sent so far. */
  done: number;
  /** Bring pictures and files. */
  pictures: boolean;
  /** Makes each picture's id this run's own. */
  salt: string;
  /** Pictures sent, by path, with their file ids. */
  uploaded: Map<string, string>;
  /** Each note's pictures that came over, by key. */
  came: Map<string, Set<string>>;
  /** Note and picture pairs tried, so a retry doesn't try them again. */
  tried: Set<string>;
  /** Pictures that couldn't come over, so another note showing one doesn't try again. */
  failed: Set<string>;
}

/** A picture's id: the same for every try in a run, and no other run's (a UUID from a hash of the run and its path). */
async function fileId(salt: string, path: string): Promise<string> {
  const b = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}\n${path}`))).slice(0, 16);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** A note's own text files, read on the device, with the rest listed by name and read when they're wanted. */
async function readExport(files: File[], spec: NotesSpec): Promise<ExportFile[]> {
  const out: ExportFile[] = [];
  let left = LIMITS.totalBytes;
  for (const f of files) {
    if (await isZip(f)) {
      for (const z of await filesFromZip(f, spec.notes, spec.nested ? { nested: spec.nested } : {})) out.push({ path: z.name, text: z.text, ...(z.modified ? { modified: z.modified } : {}), ...(z.open ? { open: z.open } : {}) });
      continue;
    }
    const path = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
    const modified = f.lastModified ? new Date(f.lastModified).toISOString() : undefined;
    if (!spec.notes.test(path)) {
      out.push({ path, text: "", ...(modified ? { modified } : {}), open: async () => f });
      continue;
    }
    left -= f.size;
    if (left < 0 || f.size > LIMITS.entryBytes) throw new FileTooBig();
    out.push({ path, text: await f.text(), ...(modified ? { modified } : {}) });
  }
  return out;
}

/** `changed`: something was added, so Sources can say when. */
export function openNotesImport(format: string, spec: NotesSpec, changed?: () => void): void {
  const sample = isSampleMode();
  const body = h("div", { class: "ytimp grimp nfimp bfimp" });
  const path = importPath(sourceOfFormat(format));
  let abort: AbortController | null = null;

  const sheet: SheetHandle = openSheet({
    label: spec.title,
    title: spec.title,
    body,
    onClose: () => {
      abort?.abort();
      window.removeEventListener("beforeunload", beforeUnload);
    },
  });

  const beforeUnload = (e: BeforeUnloadEvent) => {
    e.preventDefault();
    e.returnValue = "";
  };

  const show = (...children: Array<HTMLElement | null>) => {
    body.replaceChildren(...children.filter((c): c is HTMLElement => !!c));
    body.scrollIntoView({ block: "start" });
  };

  // ---------- 1. How to get the export, and the picker ----------

  function stepsView(problem?: string) {
    sheet.setTitle(spec.title);
    sheet.setBack(null);
    const fine = matchMedia("(pointer: fine)").matches;
    const input = h("input", { type: "file", accept: spec.accept, multiple: true, class: "ytimp-drop__input", tabindex: -1, "aria-hidden": "true" }) as HTMLInputElement;
    const choose = h("button", { class: "btn btn--primary", type: "button" }, spec.folder ? "Choose a zip or files" : "Choose the file") as HTMLButtonElement;
    choose.addEventListener("click", () => input.click());
    input.addEventListener("change", () => input.files?.length && void picked([...input.files]));
    let folderButton: HTMLElement | null = null;
    if (spec.folder) {
      const dir = h("input", { type: "file", multiple: true, class: "ytimp-drop__input", tabindex: -1, "aria-hidden": "true" }) as HTMLInputElement;
      dir.setAttribute("webkitdirectory", "");
      const b = h("button", { class: "btn btn--soft", type: "button" }, "Choose the folder") as HTMLButtonElement;
      b.addEventListener("click", () => dir.click());
      dir.addEventListener("change", () => dir.files?.length && void picked([...dir.files]));
      folderButton = h("span", {}, b, dir);
    }
    const drop = h(
      "div",
      { class: "ytimp-drop" },
      h("span", { class: "ytimp-drop__icon", "aria-hidden": "true" }, icons.arrowUp()),
      h("p", { class: "ytimp-drop__title" }, fine ? "Then drop it here" : "Then choose it here"),
      h("p", { class: "ytimp-drop__sub" }, h("span", { class: "ytimp-file" }, spec.file), "."),
      problem ? h("p", { class: "ytimp-problem", role: "alert" }, icons.close(), h("span", {}, problem)) : null,
      choose,
      folderButton,
      input
    );
    drop.addEventListener("dragover", (e) => {
      e.preventDefault();
      drop.classList.add("is-over");
    });
    drop.addEventListener("dragleave", () => drop.classList.remove("is-over"));
    drop.addEventListener("drop", (e) => {
      e.preventDefault();
      drop.classList.remove("is-over");
      const files = [...(e.dataTransfer?.files ?? [])];
      if (files.length) void picked(files);
    });
    show(
      h("div", { class: "bfimp-hero" }, backfillMark(format, "md"), h("p", { class: "ytimp__lede" }, spec.lede)),
      setupBlock({ steps: spec.steps }),
      drop,
      h("p", { class: "steps__note ytimp__privacy" }, icons.shield(), h("span", {}, spec.privacy))
    );
    if (problem) {
      drop.classList.add("has-problem");
      drop.scrollIntoView({ block: "center" });
      choose.focus({ preventScroll: true });
    }
  }

  // ---------- 2. Reading it ----------

  async function picked(files: File[]) {
    sheet.setTitle("Reading your notes");
    show(
      h(
        "div",
        { class: "ytimp-busy", role: "status" },
        h("span", { class: "meter meter--busy", "aria-hidden": "true" }, h("span", { class: "meter__fill" })),
        h("p", { class: "ytimp-busy__line" }, files.length === 1 ? `Reading ${files[0].name}…` : `Reading ${n(files.length)} files…`)
      )
    );
    await new Promise((r) => setTimeout(r, 60));
    let parsed: NotesParse;
    try {
      parsed = spec.parse(await readExport(files, spec));
    } catch (err) {
      stepsView(err instanceof FileTooBig || (err instanceof Error && /too big/.test(err.message)) ? TOO_BIG : spec.wrong);
      return;
    }
    if (!parsed.notes.length) {
      stepsView(spec.empty);
      return;
    }
    reviewView(parsed);
  }

  // ---------- 3. What's in it ----------

  function leftLines(p: NotesParse): string[] {
    const l = p.left;
    return [
      l.attachments ? `${count(l.attachments, "picture or file", "pictures and files")} ${l.attachments === 1 ? "stays" : "stay"} behind: on no note, missing from the export, or a kind Athena doesn't keep, such as video or audio.` : "",
      l.databases ? `${count(l.databases, "database's table", "databases' tables")} ${l.databases === 1 ? "stays" : "stay"} behind. ${l.databases === 1 ? "Its" : "Their"} pages come over as notes.` : "",
      l.deep ? `${count(l.deep, "note is", "notes are")} in folders more than three deep, so ${l.deep === 1 ? "it goes" : "they go"} in the deepest folder Athena keeps.` : "",
      l.cut ? `${count(l.cut, "note is", "notes are")} very long, so only the start of ${l.cut === 1 ? "it" : "each"} comes over.` : "",
      l.empty ? `${count(l.empty, "empty file is", "empty files are")} left out.` : "",
      l.trashed ? `${count(l.trashed, "note", "notes")} in the trash ${l.trashed === 1 ? "is" : "are"} left out.` : "",
      l.locked ? `${count(l.locked, "encrypted section", "encrypted sections")} in notes ${l.locked === 1 ? "stays" : "stay"} behind. To bring ${l.locked === 1 ? "it" : "them"}, decrypt ${l.locked === 1 ? "it" : "them"} in ${spec.name} and export again.` : "",
    ].filter(Boolean);
  }

  function reviewView(p: NotesParse) {
    sheet.setTitle("Ready to add");
    sheet.setBack(() => stepsView());
    const linking = p.notes.filter((x) => importLinkKeys(x.body).length).length;
    const archived = p.notes.filter((x) => x.archived).length;
    const add = h("button", { class: "btn btn--primary btn--block", type: "button" }, "Add to Notes") as HTMLButtonElement;
    const bring = h("input", { type: "checkbox", role: "switch", class: "switch", checked: true, "aria-describedby": "nimp-pictures-sub" }) as HTMLInputElement;
    add.addEventListener("click", () => {
      rememberImport(backfillMemoId(format), { at: new Date().toISOString(), items: p.notes.length, days: 0 });
      void importView(p, { totals: { ...ZERO }, ids: new Map(), done: 0, pictures: p.files > 0 && bring.checked, salt: crypto.randomUUID(), uploaded: new Map(), came: new Map(), tried: new Set(), failed: new Set() });
    });
    const pictures = p.files
      ? h(
          "label",
          { class: "row" },
          h("span", { class: "tile tile--sm" }, icons.image()),
          h(
            "span",
            { class: "row__body" },
            h("span", { class: "row__title" }, `Bring ${count(p.files, "picture or file", "pictures and files")}`),
            h("span", { class: "row__meta", id: "nimp-pictures-sub" }, "Into each note's Files. Turn this off for a quicker import of the text alone.")
          ),
          bring
        )
      : null;
    const rows = [
      { icon: icons.note(), title: `${count(p.notes.length, "note", "notes")} in Notes`, meta: "Each with the date it was written, where the export says" },
      p.folders ? { icon: icons.folder(), title: `${count(p.folders, "folder", "folders")}`, meta: "Made where you don't have them, reused where you do" } : null,
      p.tags ? { icon: icons.tag(), title: `${count(p.tags, "tag", "tags")}`, meta: "Kept on each note" } : null,
      linking ? { icon: icons.link(), title: `Links in ${count(linking, "note", "notes")}`, meta: "Each goes to the note it points at" } : null,
      archived ? { icon: icons.archive(), title: `${count(archived, "archived note", "archived notes")}`, meta: `Archived in ${spec.name}, so ${archived === 1 ? "it goes" : "they go"} straight to Archived` } : null,
    ].filter((r): r is NonNullable<typeof r> => !!r);
    show(
      h(
        "section",
        { class: "ytimp-found" },
        h("p", { class: "ytimp-found__count" }, n(p.notes.length), h("span", { class: "ytimp-found__unit" }, ` ${p.notes.length === 1 ? "note" : "notes"}`)),
        h("p", { class: "ytimp-found__sub" }, `From ${spec.name}.`),
        ...leftLines(p).map((l) => h("p", { class: "ytimp-found__left" }, l))
      ),
      h(
        "div",
        { class: "card card--flush list ytimp-opts" },
        ...rows.map((r) => h("div", { class: "row row--static" }, h("span", { class: "tile tile--sm" }, r.icon), h("span", { class: "row__body" }, h("span", { class: "row__title" }, r.title), h("span", { class: "row__meta" }, r.meta)))),
        pictures
      ),
      h("div", { class: "ytimp__actions" }, add, h("p", { class: "form__hint ytimp__again" }, "Import a newer export any time: only notes that weren't there before are added."))
    );
    add.focus({ preventScroll: true });
  }

  // ---------- 4. Adding it ----------

  /** A request, or what it would have done in sample mode, where nothing leaves the device. */
  async function post<T>(part: "notes" | "links", notes: unknown[], file: { items: number; days: number }, fake: () => T): Promise<T> {
    if (sample) {
      await new Promise((r) => setTimeout(r, 120));
      return fake();
    }
    abort = new AbortController();
    return request<T>(path, { method: "POST", body: JSON.stringify({ part, notes, file }), signal: abort.signal });
  }

  /** One picture to one note: sent the first time, linked after that. False when it can't come over. */
  async function bring(p: NotesParse, run: Run, noteId: string, path: string): Promise<boolean> {
    if (sample) {
      await new Promise((r) => setTimeout(r, 40));
      run.uploaded.set(path, path);
      return true;
    }
    // Turned away (too big, a kind Athena doesn't keep, gone): this one stays behind. Anything else stops the run.
    const refused = (err: unknown) => err instanceof ApiError && !!err.status && err.status >= 400 && err.status < 500 && err.status !== 401 && err.status !== 403;
    const sent = run.uploaded.get(path);
    if (sent) {
      try {
        await attachNoteFile(noteId, sent);
        return true;
      } catch (err) {
        if (refused(err)) return false;
        throw err;
      }
    }
    let blob: Blob | null;
    try {
      blob = await p.open(path);
    } catch {
      blob = null;
    }
    if (!blob) return false;
    const ready = await prepareFile(new File([blob], path.split("/").pop() || "Picture", { type: mimeOf(path) || blob.type }));
    if ("error" in ready) return false;
    const id = await fileId(run.salt, path);
    abort = new AbortController();
    try {
      await uploadFile({ id, file: ready.blob, name: ready.meta.name, thumb: ready.thumb, width: ready.meta.width ?? undefined, height: ready.meta.height ?? undefined, link: { note: noteId } }, undefined, abort.signal);
    } catch (err) {
      if (refused(err)) return false;
      throw err;
    }
    run.uploaded.set(path, id);
    return true;
  }

  async function importView(p: NotesParse, run: Run) {
    sheet.setTitle(spec.title);
    sheet.setBack(null);
    const file = { items: p.notes.length, days: 0 };
    const batches = batchNotes(p.notes);
    const totals = run.totals;
    const total = p.notes.length;
    const work = run.pictures ? p.notes.flatMap((x) => (x.files ?? []).map((path) => ({ key: x.key, path }))) : [];

    const fill = h("span", { class: "meter__fill" });
    const meter = h("span", { class: "meter ytimp-meter", role: "progressbar", "aria-valuemin": "0", "aria-label": "Added so far" }, fill);
    const now = h("p", { class: "ytimp-run__now" });
    const counter = h("span", {});
    const stop = h("button", { class: "btn btn--soft btn--block", type: "button" }, "Stop") as HTMLButtonElement;
    let stopped = false;
    stop.addEventListener("click", () => {
      stopped = true;
      stop.disabled = true;
      stop.textContent = "Stopping…";
      abort?.abort();
    });
    show(
      h("section", { class: "ytimp-run", "aria-live": "polite" }, now, meter, h("p", { class: "ytimp-run__meta" }, counter)),
      h("p", { class: "steps__note ytimp__keep" }, icons.clock(), h("span", {}, "Keep this open until it's done. If you stop, what's added stays.")),
      h("div", { class: "ytimp__actions" }, stop)
    );
    const paint = (done: number, of: number, unit: [string, string], line: string) => {
      fill.style.setProperty("--p", `${Math.max(2, Math.round((done / Math.max(1, of)) * 1000) / 10)}%`);
      meter.setAttribute("aria-valuemax", String(of));
      meter.setAttribute("aria-valuenow", String(done));
      meter.setAttribute("aria-valuetext", `${n(done)} of ${count(of, unit[0], unit[1])}`);
      now.textContent = line;
      counter.textContent = `${n(done)} of ${count(of, unit[0], unit[1])}`;
    };

    window.addEventListener("beforeunload", beforeUnload);
    try {
      // The notes, a batch at a time, from where it stopped.
      let seen = 0;
      for (const batch of batches) {
        if (seen + batch.length <= run.done) {
          seen += batch.length;
          continue;
        }
        if (stopped) break;
        paint(run.done, total, ["note", "notes"], "Adding notes…");
        const r = await post<NotesResult>("notes", batch.map(({ files: _files, ...note }) => note), file, () => ({ created: batch.length, archived: batch.filter((x) => x.archived).length, kept: 0, folders_made: 0, folders_full: 0, keys: batch.map((x) => x.key), ids: Object.fromEntries(batch.map((x) => [x.key, x.key])) }));
        totals.created += r.created;
        totals.archived += r.archived;
        totals.kept += r.kept;
        totals.folders_made += r.folders_made;
        totals.folders_full += r.folders_full;
        for (const [k, id] of Object.entries(r.ids ?? {})) run.ids.set(k, id);
        seen += batch.length;
        run.done = seen;
      }
      // Then each new note's pictures and files, one at a time.
      const mine = work.filter((w) => run.ids.has(w.key));
      for (let i = 0; i < mine.length && !stopped; i++) {
        const { key, path } = mine[i];
        const pair = `${key}\n${path}`;
        if (run.tried.has(pair) || run.failed.has(path)) continue;
        paint(i, mine.length, ["picture or file", "pictures and files"], "Adding pictures and files…");
        const first = !run.uploaded.has(path);
        const ok = await bring(p, run, run.ids.get(key)!, path);
        run.tried.add(pair);
        // Each picture counts once, however many notes show it.
        if (ok) {
          if (first) totals.files_added++;
          (run.came.get(key) ?? run.came.set(key, new Set()).get(key)!).add(path);
        } else {
          run.failed.add(path);
          totals.files_failed++;
        }
      }
      // Then the links, and where each picture sat, on the notes this import made.
      if (!stopped) {
        paint(total, total, ["note", "notes"], "Linking notes…");
        const linking = p.notes.filter((x) => run.ids.has(x.key) && (importLinkKeys(x.body).length || (run.came.get(x.key)?.size && importFileKeys(x.body).length)));
        for (const batch of batchNotes(linking)) {
          if (stopped) break;
          const r = await post<LinksResult>("links", batch.map((x) => ({ key: x.key, body: x.body, files: [...(run.came.get(x.key) ?? [])] })), file, () => ({ linked: batch.length, changed: 0 }));
          totals.linked += r.linked;
          totals.changed += r.changed;
        }
      }
    } catch (err) {
      window.removeEventListener("beforeunload", beforeUnload);
      const lost = !(stopped || (err instanceof DOMException && err.name === "AbortError"));
      if (!lost && !body.isConnected) return;
      stoppedView(p, run, lost);
      return;
    }
    window.removeEventListener("beforeunload", beforeUnload);
    if (stopped) stoppedView(p, run, false);
    else doneView(totals);
  }

  // ---------- 5. Stopped, or the connection went ----------

  function stoppedView(p: NotesParse, at: Run, lost: boolean) {
    sheet.setTitle(lost ? "Lost the connection" : "Stopped");
    const carry = h("button", { class: "btn btn--primary btn--block", type: "button" }, lost ? "Try again" : "Carry on") as HTMLButtonElement;
    carry.addEventListener("click", () => void importView(p, at));
    const close = h("button", { class: "btn btn--ghost btn--block", type: "button" }, "Close");
    close.addEventListener("click", () => sheet.close());
    if (at.totals.created) void runSync();
    show(
      h(
        "section",
        { class: "ytimp-end" },
        h("span", { class: `ytimp-end__mark ytimp-end__mark--${lost ? "warn" : "quiet"}`, "aria-hidden": "true" }, lost ? icons.wifiOff() : icons.hourglass()),
        h("p", { class: "ytimp-end__title" }, at.done ? `${n(at.done)} of ${count(p.notes.length, "note", "notes")} done` : "Nothing added yet"),
        h("p", { class: "ytimp-end__sub" }, lost ? "Carry on when you're back online. Nothing is added twice." : "What's added stays. Carry on now, or import the same export later: nothing is added twice.")
      ),
      h("div", { class: "ytimp__actions" }, carry, close)
    );
    carry.focus({ preventScroll: true });
  }

  // ---------- 6. Done ----------

  function doneView(t: Totals) {
    sheet.setTitle(spec.title);
    const fresh = t.created > 0 && !sample;
    if (fresh) {
      changed?.();
      void runSync();
    }
    const open = fresh ? h("a", { class: "btn btn--primary btn--block", href: "#/notes" }, "Open Notes") : h("button", { class: "btn btn--primary btn--block", type: "button" }, "Done");
    open.addEventListener("click", () => sheet.close());
    const extra = (sample ? [] : [
      t.archived ? `${count(t.archived, "of them was", "of them were")} archived in ${spec.name}, so ${t.archived === 1 ? "it's" : "they're"} in Archived.` : "",
      t.folders_made ? `${count(t.folders_made, "folder", "folders")} made.` : "",
      t.files_added ? `${count(t.files_added, "picture or file", "pictures and files")} added to ${t.files_added === 1 ? "its note's" : "their notes'"} Files.` : "",
      t.files_failed ? `${count(t.files_failed, "picture or file", "pictures and files")} couldn't come over: too big, or a kind this device can't open.` : "",
      t.linked ? `Links in ${count(t.linked, "note", "notes")} now open the notes they point at.` : "",
      t.kept ? `${count(t.kept, "note was", "notes were")} already here from an earlier import, so ${t.kept === 1 ? "it stays" : "they stay"} as ${t.kept === 1 ? "it is" : "they are"}.` : "",
      t.changed ? `${count(t.changed, "note", "notes")} you changed during the import kept ${t.changed === 1 ? "its" : "their"} links as plain text.` : "",
      t.folders_full ? `You have as many folders as Athena allows, so ${count(t.folders_full, "note", "notes")} went in a folder higher up.` : "",
    ]).filter(Boolean);
    show(
      h(
        "section",
        { class: "ytimp-end" },
        h("span", { class: `ytimp-end__mark ytimp-end__mark--${fresh ? "good" : "quiet"}`, "aria-hidden": "true" }, icons.check()),
        h("p", { class: "ytimp-end__title" }, sample ? `${count(t.created, "note", "notes")} ready` : fresh ? `Added ${count(t.created, "note", "notes")}` : "Nothing new to add"),
        h(
          "p",
          { class: "ytimp-end__sub" },
          sample ? "This is sample mode, so nothing left this device. In your own copy, they'd be in Notes now." : fresh ? `From ${spec.name}, in Notes.` : "Every note in this export is already in Athena."
        ),
        ...extra.map((e) => h("p", { class: "ytimp-end__extra" }, e))
      ),
      h("div", { class: "ytimp__actions" }, open)
    );
    open.focus({ preventScroll: true });
  }

  stepsView();
}
