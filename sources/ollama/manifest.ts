// Ollama: open models on a server the owner runs. No key: its page takes the server's address, and an optional key for
// a server behind one. Its models are whatever the server has pulled (./server.ts reads them), with no notes of
// Athena's, so AI models says each is not tested with Athena.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "ollama",
  label: "Ollama",
  tagline: "Models on your own server",
  icon: "sparkle",
  category: "other",
  order: 30_600,
  regions: "*",
  hosts: [],
  account: false,
  url: "",
  auth: "none",
  connections: [{ id: "server", auth: "none", via: "settings", provides: ["ai"] }],
  capabilities: {
    ai: {
      maker: {
        company: "Ollama",
        protocol: "chat",
        // The address can be anyone's server, so the agreement is asked for, in words about that server.
        ownServer: true,
        passesOn: "Nothing goes to a company unless your server passes it on.",
        free: true,
      },
    },
  },
  settings: [
    {
      id: "address",
      kind: "text",
      label: "Address",
      help: "Where your Ollama server answers. Athena runs on Netlify, so the server has to be reachable from the internet, not just on your home network.",
      placeholder: "https://ollama.example.com",
      required: true,
    },
    {
      id: "api_key",
      kind: "secret",
      label: "Key",
      help: "Only if your server asks for one.",
      placeholder: "Paste it here",
      required: false,
    },
  ],
  app: { noMark: true },
  scope: "",
  readTools: [],
  recipes: [],
  help: "Any job you give an Ollama model sends your server what it reads. Nothing goes to a company unless your server passes it on.",
});
