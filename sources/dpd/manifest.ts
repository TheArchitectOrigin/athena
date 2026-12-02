// DPD (UK): tracking links for its parcels. Checked 6 Nov 2026 with a sample number.
import { defineCarrier } from "../../lib/capabilities/parcels";

export default defineCarrier({
  id: "dpd",
  order: 20020,
  regions: ["GB"],
  carrier: {
    name: "DPD",
    aliases: /^dpd/,
    shape: /^\d{14}$/,
    link: (n) => `https://track.dpd.co.uk/parcels/${encodeURIComponent(n)}`,
  },
});
