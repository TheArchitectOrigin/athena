/**
 * The metadata capability's server half: from here on a source whose connections provide `metadata` must hand defineServer a
 * MetadataImplementation (lib/capabilities/metadata.ts), and a source that doesn't provide it can't. Types only.
 */
import type { MetadataImplementation } from "./metadata";

declare module "../../netlify/lib/sources" {
  interface CapabilityImplementations {
    metadata: MetadataImplementation;
  }
}

export type { MetadataImplementation };
