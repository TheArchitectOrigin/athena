// Notion's `documents` on the contract kit (lib/capabilities/documents.test-kit.ts): a fake MCP client behind the real
// callDocumentsWrite, so notionWriteProblem's refusals run for real.
import { documentsContract, type DocumentsWorld } from "../../lib/capabilities/documents.test-kit";
import manifest from "./manifest";
import { notionDocuments } from "./server";

const ACCOUNT = "5a3e0000-0000-4000-8000-0000000d0c51";
const PARENT = "1a2b3c4d5e6f40718293a4b5c6d7e8f9";

function world(): DocumentsWorld {
  const calls: string[] = [];
  let pages = 0;
  const text = (t: string) => ({ content: [{ type: "text", text: t }] });
  const client = {
    async callTool(req: { name: string; arguments: Record<string, unknown> }) {
      calls.push(req.name);
      if (req.name === "notion-search") return text(JSON.stringify({ results: [{ id: PARENT, title: "Projects", url: `https://www.notion.so/Projects-${PARENT}`, type: "page" }] }));
      if (req.name === "notion-create-pages") {
        const id = `${String(++pages).padStart(8, "0")}aaaa4aaa8aaa000000000000`;
        return text(JSON.stringify({ pages: [{ id, url: `https://www.notion.so/Page-${id}` }] }));
      }
      return text("ok");
    },
    async listTools() {
      return { tools: [] };
    },
  };
  return {
    connectorId: ACCOUNT,
    calls: () => calls.length,
    io: {
      fetch: (async () => {
        throw new Error("Notion is reached through MCP");
      }) as typeof fetch,
      open: async () => ({ connector: { id: ACCOUNT, name: "Notion", provider: "notion", allowed_tools: ["notion-search"] }, client, close: async () => undefined }) as never,
      account: async () => null,
    },
  };
}

documentsContract(manifest, notionDocuments, { world, parent: PARENT, stranger: "9f8e7d6c5b4a40398271a6b5c4d3e2f1" });
