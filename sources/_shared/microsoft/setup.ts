// The steps for registering Athena with Microsoft, for Outlook mail and calendar (app/src/components/setup-steps.ts).
import type { SetupGuideMeta } from "../../../lib/sources/types";

export const MICROSOFT_CLIENT_GUIDE: SetupGuideMeta = {
  minutes: 5,
  steps: [
    {
      title: "Register Athena with Microsoft",
      sub: "Choose New registration and name it Athena. For who can sign in, pick the option that includes personal Microsoft accounts.",
      open: "https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade",
    },
    { title: "Add this address", sub: "Under Redirect URI, choose Web and paste it.", copy: "redirect" },
    { title: "Copy the Application (client) ID", sub: "It's on the app's Overview page.", fields: "id" },
    { title: "Make a secret", sub: "Under Certificates & secrets, choose New client secret and pick 24 months. Copy the Value, not the Secret ID.", fields: "secret" },
  ],
  heads_up: "A work account may need your IT admin to approve Athena first.",
};
