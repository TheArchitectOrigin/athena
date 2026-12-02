// Google Docs: "Send to Google Docs" only, with drive.file (./adapter.ts; `documents` in server.ts).
import { defineSource } from "../../lib/sources/types";
import type { DocumentsInfo } from "../../lib/capabilities/documents";
import { DRIVE_FILE_SCOPE, GOOGLE_DOCS_URL } from "./preset";
import { googleClientGuide } from "../_shared/google/setup";

export default defineSource({
  id: "google-docs",
  label: "Google Docs",
  tagline: "Notes you send, as new docs",
  icon: "note",
  category: "docs",
  order: 870,
  regions: "*",
  hosts: ["docs.googleapis.com", "www.googleapis.com", "oauth2.googleapis.com"],
  privateHosts: ["docs.google.com", "drive.google.com"],
  aliases: ["google drive", "drive", "docs", "gdocs", "export", "share a note"],
  url: GOOGLE_DOCS_URL,
  auth: "oauth",
  connections: [{ id: "oauth", auth: "oauth", via: "direct", provides: ["documents"] }],
  capabilities: {
    documents: {
      noun: "doc",
      openIn: "Open in Docs",
      where: "in your Athena folder",
      undone: "Undone · in Drive's trash",
      undoneToast: "Doc moved to Drive's trash",
      setup: "Add Google Docs in Sources first",
      link: "https://docs.google.com/document/d/{id}/edit",
    } satisfies DocumentsInfo,
  },
  scope: DRIVE_FILE_SCOPE,
  needsOwnClient: true,
  ownClientLabel: "Google",
  readTools: [],
  recipes: [],
  help:
    "Athena makes a folder called Athena in your Drive and puts each note you send there as a new doc. It asks only for drive.file, so it can see and change the files it made and nothing else in your Drive. Use the same OAuth client as Gmail: turn on the Google Docs API and the Google Drive API in its project.",
  live: {
    meta: "Notes you send",
    foot: "Athena can see and change only the docs it made, in its Athena folder.",
    added: { title: "Send notes to Google Docs", sentence: "Open a note and choose Send to Google Docs. The doc goes in an Athena folder in your Drive." },
  },
  app: { clientGuide: googleClientGuide({ name: "Google Docs API" }) },
});
