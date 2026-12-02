/**
 * What DVLA's and DVSA's lookups share (sources/dvla/api.ts, sources/dvsa-mot/api.ts): one call with a timeout, the
 * "busy" words, and the error "Check connection" throws. Server only. A registration never goes in a log line or an
 * error message: only a host and a status code are logged.
 */
const TIMEOUT_MS = 8_000;

export async function call(f: typeof fetch, url: string, init: RequestInit): Promise<Response | null> {
  try {
    return await f(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (error) {
    console.error(`Athena car: ${new URL(url).host} didn't answer`, error instanceof Error ? error.name : "");
    return null;
  }
}

export const busy = (who: string) => `${who} is busy right now. Athena tries again tomorrow, or now with Check again.`;

/** A key that didn't work when the account was checked. `owner`: the owner can fix it by pasting it again. */
export class CarKeyError extends Error {
  constructor(message: string, readonly owner = false) {
    super(message);
    this.name = "CarKeyError";
  }
}
