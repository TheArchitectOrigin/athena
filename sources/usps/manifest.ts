// USPS: tracking links for its parcels. USPS refuses automated visits, so the link follows its published format.
import { defineCarrier } from "../../lib/capabilities/parcels";

export default defineCarrier({
  id: "usps",
  order: 20020,
  regions: ["US"],
  carrier: {
    name: "USPS",
    aliases: /^usps\b|^us ?postal|^united states postal|^priority mail|^ground advantage/,
    // 20 to 22 digits starting 91 to 95 at home; two letters, nine digits and US from abroad.
    shape: /^9[1-5]\d{18,20}$|^[A-Z]{2}\d{9}US$/,
    link: (n) => `https://tools.usps.com/go/TrackConfirmAction?tLabels=${encodeURIComponent(n)}`,
  },
});
