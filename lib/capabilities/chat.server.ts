/**
 * The server half of `chat.drafts`: the port lib/drafts.ts looks a person's handle up through, and reads the owner's
 * own messages for their voice. Loaded when it's needed, so a server module imports no client.
 */
import type { ChatPort } from "./chat";

export interface ChatDraftsSource {
  port(): Promise<ChatPort>;
}

declare module "../../netlify/lib/sources" {
  interface CapabilityImplementations {
    "chat.drafts": ChatDraftsSource;
  }
}
