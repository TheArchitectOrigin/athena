/**
 * A failure in enough detail to act on, as one line of plain text: the error's kind, the HTTP status, code and
 * request id a service sent, and each cause underneath. "fetch failed" alone says nothing; its cause names the
 * host and the reason ("getaddrinfo ENOTFOUND", "UND_ERR_CONNECT_TIMEOUT").
 *
 * For a run's stored error, which the app shows under "Details", and for the server log.
 */
const MAX_CAUSES = 4;

export function errorDetail(error: unknown, max = 1500): string {
  const parts: string[] = [];
  const seen = new Set<unknown>();
  let e: unknown = error;
  while (e !== undefined && e !== null && parts.length < MAX_CAUSES && !seen.has(e)) {
    seen.add(e);
    const line = oneError(e);
    if (line && line !== parts.at(-1)) parts.push(line);
    e = e instanceof Error ? e.cause : undefined;
  }
  const text = parts.join(" ← caused by ") || "unknown error";
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** The lines of a stack below its message, for the server log only: the stored error stays short. */
export function stackLines(error: unknown, lines = 8): string {
  if (!(error instanceof Error) || !error.stack) return "";
  return error.stack
    .split("\n")
    .filter((l) => /^\s+at /.test(l))
    .slice(0, lines)
    .join("\n");
}

function oneError(e: unknown): string {
  if (typeof e === "string") return e;
  if (!(e instanceof Error)) {
    try {
      return JSON.stringify(e)?.slice(0, 300) ?? String(e);
    } catch {
      return String(e);
    }
  }
  const x = e as Error & { status?: unknown; code?: unknown; requestID?: unknown };
  const tags: string[] = [];
  if (typeof x.status === "number" && !String(e.message).startsWith(String(x.status))) tags.push(`HTTP ${x.status}`);
  if ((typeof x.code === "string" || typeof x.code === "number") && !String(e.message).includes(String(x.code))) tags.push(String(x.code));
  if (typeof x.requestID === "string" && x.requestID) tags.push(`request ${x.requestID}`);
  const kind = e.name && e.name !== "Error" ? e.name : "";
  const tagText = tags.length ? `(${tags.join(", ")})` : "";
  let message = (e.message || "").trim();
  if (e instanceof AggregateError && e.errors.length) message = [message, `[${e.errors.slice(0, 3).map(oneError).join("; ")}]`].filter(Boolean).join(" ");
  if (!kind) return [message, tagText].filter(Boolean).join(" ");
  const head = [kind, tagText].filter(Boolean).join(" ");
  return message ? `${head}: ${message}` : head;
}
