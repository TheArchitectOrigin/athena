// Google Docs' `documents` on the contract kit (lib/capabilities/documents.test-kit.ts): Google's API is faked at
// fetch, so the request gate in netlify/lib/connectors/google-docs.ts runs for real.
import { documentsContract, type DocumentsWorld } from "../../lib/capabilities/documents.test-kit";
import manifest from "./manifest";
import { googleDocsDocuments } from "./server";

const ACCOUNT = "5a3e0000-0000-4000-8000-0000000d0c50";

function world(): DocumentsWorld {
  const calls: string[] = [];
  let docs = 0;
  const ok = (data: unknown) => new Response(JSON.stringify(data), { status: 200, headers: { "Content-Type": "application/json" } });
  const fetch = (async (input: string | URL, init?: RequestInit) => {
    const u = String(input);
    calls.push(`${init?.method ?? "GET"} ${u}`);
    if (u.startsWith("https://www.googleapis.com/drive/v3/files?q=")) return ok({ files: [] });
    if (u.startsWith("https://www.googleapis.com/drive/v3/files?fields=id,webViewLink")) {
      const id = `doc${String(++docs).padStart(13, "0")}`;
      return ok({ id, webViewLink: `https://docs.google.com/document/d/${id}/edit?usp=drivesdk` });
    }
    if (u.startsWith("https://www.googleapis.com/drive/v3/files?fields=id")) return ok({ id: "folder1234567890" });
    if (u.endsWith(":batchUpdate")) return ok({ replies: [] });
    if (u.startsWith("https://docs.googleapis.com/v1/documents/")) return ok({ body: { content: [{ endIndex: 1 }, { endIndex: 120 }] } });
    if (init?.method === "PATCH") return ok({});
    return new Response(JSON.stringify({ error: { message: "unexpected" } }), { status: 400 });
  }) as typeof globalThis.fetch;
  return {
    connectorId: ACCOUNT,
    calls: () => calls.length,
    io: {
      fetch,
      open: async () => {
        throw new Error("Google Docs isn't an MCP account");
      },
      account: async () =>
        ({
          connector: { id: ACCOUNT, name: "Google Docs", provider: "google-docs", auth_type: "oauth", scope: "https://www.googleapis.com/auth/drive.file" },
          secrets: { ownClient: { client_id: "x.apps.googleusercontent.com", client_secret: "s" }, tokens: { access_token: "tok", refresh_token: "r", expires_in: 3600, obtained_at: Date.now() } },
        }) as never,
    },
  };
}

documentsContract(manifest, googleDocsDocuments, { world, stranger: "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms" });
