/**
 * Marks for the file imports in Sources (sources/<id>/file-mark.ts, through sources/marks.ts): drawn inline, nothing
 * fetched, in each service's own colour, the way brand-logo.ts draws the accounts'. Simple shapes that suggest the
 * app, not copies of its icon, except TfL's roundel, which is how TfL is named everywhere.
 */
import { svg } from "../lib/dom";
import type { LogoSize } from "./brand-logo";
import { SOURCE_FILE_MARKS } from "../../../sources/marks";
import { sourceOfFormat } from "../lib/import-target";

/** A file import's format, as its manifest's importer names it ("apple_music"). */
export type FileImportFormat = string;

export function backfillMark(format: FileImportFormat, size: LogoSize = "md"): HTMLElement {
  const el = document.createElement("span");
  el.className = `logo logo--${size} logo--file-${format}`;
  el.setAttribute("aria-hidden", "true");
  const mark = SOURCE_FILE_MARKS[sourceOfFormat(format)];
  if (mark) el.append(svg(mark));
  return el;
}
