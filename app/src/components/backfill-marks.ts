/**
 * Marks for the file imports in Sources (sources/<id>/file-mark.ts, through sources/marks.ts): drawn inline, nothing
 * fetched, in each service's own colour, the way brand-logo.ts draws the accounts'. Simple shapes that suggest the
 * app, not copies of its icon, except TfL's roundel, which is how TfL is named everywhere. A source with no mark of its
 * own (`app.noMark` in its manifest) shows its manifest's icon instead, as an account does.
 */
import { svg } from "../lib/dom";
import { icons } from "./icons";
import type { LogoSize } from "./brand-logo";
import { SOURCE_FILE_MARKS } from "#sources/marks";
import { SOURCE_MANIFESTS } from "#sources/index";
import { sourceOfFormat } from "../lib/import-target";

/** A file import's format, as its manifest's importer names it ("apple_music"). */
export type FileImportFormat = string;

export function backfillMark(format: FileImportFormat, size: LogoSize = "md"): HTMLElement {
  const source = sourceOfFormat(format);
  const mark = SOURCE_FILE_MARKS[source];
  const icon = mark ? undefined : icons[SOURCE_MANIFESTS.find((m) => m.id === source)?.icon as keyof typeof icons];
  const el = document.createElement("span");
  el.className = `logo logo--${size} ${mark || !icon ? `logo--file-${format}` : "logo--icon"}`;
  el.setAttribute("aria-hidden", "true");
  if (mark) el.append(svg(mark));
  else if (icon) el.append(icon());
  return el;
}
