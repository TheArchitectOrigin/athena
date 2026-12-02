-- Athena — Off, Ask me first or Allow for each write an account has (lib/capabilities/writes.ts).
--
-- connectors.write_policy holds the owner's choice per write capability
-- ("mail.drafts", "calendar.rsvp", "calendar.write", "documents"): "off",
-- "ask" or "allow". A capability with no value reads from its switch as
-- before: on is "ask", off is "off". The switches themselves (scopes,
-- Athena's markers, the parent page) stay where they are, so nothing acts
-- differently until the owner picks Allow.
--
-- Mirrored at db/schema.sql. Safe to run twice.

ALTER TABLE connectors ADD COLUMN IF NOT EXISTS write_policy JSONB NOT NULL DEFAULT '{}'::jsonb;
