// The steps for making a Google sign-in client, for every Google source (app/src/components/setup-steps.ts).
import type { SetupGuideMeta } from "../../../lib/sources/types";

/** `api` is the API to turn on, by name and by its id in Google's library ("gmail.googleapis.com"). */
export function googleClientGuide(api: { name: string; id?: string }): SetupGuideMeta {
  return {
    minutes: 5,
    steps: [
      { title: `Turn on the ${api.name}`, sub: "If Google asks for a project first, make one called Athena.", open: `https://console.cloud.google.com/apis/library${api.id ? `/${api.id}` : ""}` },
      { title: "Name the sign-in screen", sub: "App name Athena, your own email, and External when it asks who can use it.", open: "https://console.cloud.google.com/auth/branding" },
      { title: "Publish it", sub: "Under Audience, choose Publish app. Left in Testing, Google signs you out every 7 days.", open: "https://console.cloud.google.com/auth/audience" },
      { title: "Create a sign-in client", sub: "Choose Web application, and add this address under Authorised redirect URIs.", open: "https://console.cloud.google.com/auth/clients/create", copy: "redirect" },
      { title: "Paste the client ID and secret", fields: "both" },
    ],
    heads_up: "When you sign in, Google warns that it hasn't checked this app. It's your own app, so choose Advanced, then Go to Athena.",
  };
}
