// InPost (UK), which Yodel's links now land on: tracking links for its parcels. Checked 6 Nov 2026 with a sample number.
import { defineCarrier } from "../../lib/capabilities/parcels";

export default defineCarrier({
  id: "inpost",
  order: 20050,
  regions: ["GB"],
  carrier: {
    name: "InPost",
    aliases: /^inpost|^yodel/,
    link: (n) => `https://inpost.co.uk/tracking/result?parcel_code=${encodeURIComponent(n)}`,
  },
});
