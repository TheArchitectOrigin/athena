// Royal Mail: tracking links for its parcels. Royal Mail refuses automated visits, so the link follows its published format.
import { defineCarrier } from "../../lib/capabilities/parcels";

export default defineCarrier({
  id: "royal-mail",
  order: 20010,
  regions: ["GB"],
  carrier: {
    name: "Royal Mail",
    aliases: /^royal ?mail|^rm ?(tracked|signed)/,
    shape: /^[A-Z]{2}\d{9}GB$/,
    link: (n) => `https://www.royalmail.com/track-your-item#/tracking-results/${encodeURIComponent(n)}`,
  },
});
