// Uber's receipts: a ride, or an Uber Eats order from the same domain. Its trip and order ids are uuids, often only in
// the receipt's links.
import type { ReceiptParser } from "../../lib/receipts-kit";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

const parser: ReceiptParser = {
  sender: (email, senders) => {
    const eats = /uber\s?eats/i.test(email.from) || /uber\s?eats|your .*order/i.test(email.subject) || /ubereats\.com|you ordered from/i.test(email.text);
    return senders.find((s) => s.kind === (eats ? "takeaway" : "ride")) ?? null;
  },
  ref: (text) => (new RegExp(`(?:trips?|orders?)/(${UUID})`, "i").exec(text) ?? new RegExp(`\\b(?:trip|order)\\s*(?:id)?[:#]?\\s*(${UUID})`, "i").exec(text))?.[1].toLowerCase(),
};
export default parser;
