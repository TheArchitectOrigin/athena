// A title for matching across imports and services (a Netflix show, an iPlayer programme, an Apple Music track).
/** A title for matching: case, accents, punctuation, "&" and a leading "The" ignored. */
export function titleKey(title: string): string {
  return title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/^the /, "");
}
