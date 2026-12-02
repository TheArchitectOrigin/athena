/**
 * The art capability's server half: from here on a source whose connections provide `art` must hand defineServer a
 * ArtImplementation (lib/capabilities/art.ts), and a source that doesn't provide it can't. Types only.
 */
import type { ArtImplementation } from "./art";

declare module "../../netlify/lib/sources" {
  interface CapabilityImplementations {
    art: ArtImplementation;
  }
}

export type { ArtImplementation };
