/**
 * The genres capability's server half: from here on a source whose connections provide `genres` must hand defineServer a
 * GenresImplementation (lib/capabilities/genres.ts), and a source that doesn't provide it can't. Types only.
 */
import type { GenresImplementation } from "./genres";

declare module "../../netlify/lib/sources" {
  interface CapabilityImplementations {
    genres: GenresImplementation;
  }
}

export type { GenresImplementation };
