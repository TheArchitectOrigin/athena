/**
 * How a write arrived, when that's decided by what's running rather than by the writer: Ask's tools are the same code
 * whether the owner asked or a flow ran them, so a flow runs them inside withVia("flow") and they write `flow`
 * (lib/provenance.ts). The outermost holds: Ask's tools run inside withVia("ask"), which a flow around them keeps as
 * `flow`; a by-hand writer (a booking added on the form) asks provenanceIn("manual") and gets Ask's or the flow's
 * when one of them called it. Server-side only.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type { Provenance, Via } from "./provenance";

const scope = new AsyncLocalStorage<Via>();

/** Run `fn` with writes inside it arriving `via`, unless something around it already set one. */
export function withVia<T>(via: Via, fn: () => Promise<T>): Promise<T> {
  return scope.getStore() ? fn() : scope.run(via, fn);
}

/** The way in for what's running now, or `fallback` outside any scope. No source: the caller adds one it knows. */
export function provenanceIn(fallback: Via): Provenance {
  return { via: scope.getStore() ?? fallback };
}
