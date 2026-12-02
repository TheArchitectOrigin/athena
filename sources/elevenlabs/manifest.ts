// ElevenLabs: Athena's voice in Talk, and its ears for Talk and dictation, with the owner's own key (./api.ts). No
// account in the directory: the key is set on its page in Settings → Services, which ./panel.ts draws.
import { defineSource } from "../../lib/sources/types";

export default defineSource({
  id: "elevenlabs",
  label: "ElevenLabs",
  tagline: "Voice for Talk and dictation",
  icon: "mic",
  category: "other",
  order: 20_000,
  regions: "*",
  hosts: ["api.elevenlabs.io"],
  account: false,
  url: "https://api.elevenlabs.io",
  auth: "none",
  connections: [{ id: "key", auth: "none", via: "settings", provides: ["voice.speak", "voice.listen"] }],
  capabilities: {
    "voice.speak": { model: "Eleven v4 Turbo" },
    "voice.listen": { model: "Scribe v2", live: true },
  },
  settings: [
    { id: "api_key", kind: "secret", label: "API key", placeholder: "Paste it here" },
    { id: "voice", kind: "select", label: "Voice", help: "Athena's voice in Talk", options: "server" },
  ],
  scope: "",
  readTools: [],
  recipes: [],
  help: "While you talk, your voice goes to ElevenLabs to be written down, and Athena's replies go there to be spoken. Nothing is sent when Talk is off.",
});
