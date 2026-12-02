/**
 * Every chat source's chat.drafts port (lib/capabilities/chat.ts), by storage key, from the sources' server modules.
 * Each loads its source's code on first use.
 */
import { SOURCE_SERVERS } from "../../../sources/server";
import { capabilityOf } from "../sources";
import { storageKeyOf } from "../../../lib/sources/types";
import type { ChatPort, ChatPorts } from "../../../lib/capabilities/chat";

export const chatPorts: ChatPorts = Object.fromEntries(
  SOURCE_SERVERS.flatMap((s) => {
    const impl = capabilityOf(s, "chat.drafts");
    if (!impl) return [];
    const port: ChatPort = {
      findMember: async (person) => (await impl.port()).findMember(person),
      ownMessages: async () => (await impl.port()).ownMessages(),
    };
    return [[storageKeyOf(s.id), port] as const];
  }),
);
