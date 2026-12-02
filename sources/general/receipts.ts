// Receipt senders with no folder of their own. One line each: the domain their receipts come from, what they are
// (ride, takeaway or order) and the name Days shows:
//   { from: "example.com", kind: "order", name: "Example Shop" },
// Their receipts get the generic reading: the total, the date, the merchant or restaurant, and the order number or
// ride id to dedupe by (lib/receipts-kit.ts). A sender that needs more has its own folder and receipts.ts.
import type { ReceiptSender } from "../../lib/sources/types";

export const RECEIPTS: ReceiptSender[] = [
  { from: ["deliveroo.co.uk", "deliveroo.com", "deliveroo.ie", "deliveroo.fr", "deliveroo.be", "deliveroo.it", "deliveroo.nl"], kind: "takeaway", name: "Deliveroo" },
  { from: ["just-eat.co.uk", "justeat.co.uk", "just-eat.com", "justeat.com", "just-eat.ie", "justeat.ie"], kind: "takeaway", name: "Just Eat" },
];
