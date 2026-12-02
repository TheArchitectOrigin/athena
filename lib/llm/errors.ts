/** A model this deploy can't reach: no AI source set up for its maker (lib/capabilities/ai.server.ts). The owner reads `message`. */
export class ProviderUnavailable extends Error {
  constructor(
    public provider: string,
    message = "That model isn't available on this deploy.",
  ) {
    super(message);
    this.name = "ProviderUnavailable";
  }
}
