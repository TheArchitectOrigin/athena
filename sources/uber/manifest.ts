// Uber: ride and Uber Eats receipts, read from the owner's email. No account.
import { defineReceiptSource } from "../../lib/receipts-kit";
import parse from "./receipts";

export default defineReceiptSource({
  id: "uber",
  label: "Uber",
  order: 30_100,
  regions: "*",
  receipts: {
    senders: [
      { from: "uber.com", kind: "ride", name: "Uber" },
      { from: "uber.com", kind: "takeaway", name: "Uber Eats" },
    ],
    parse,
  },
});
