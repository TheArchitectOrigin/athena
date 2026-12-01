-- Athena — a source's or a capability's signal as a Team event (lib/proactive/signals.ts), so a flow can start on
-- it ("when a regular payment goes up"). The row also keeps the signal until it has gone out: its facets, sealed under
-- the data key like every event's, hold the signal's rule, key and words.
--
-- Widens the kind check; nothing else changes. Safe to run twice. Mirrored at db/schema.sql.

ALTER TABLE team_events DROP CONSTRAINT IF EXISTS team_events_kind_check;
ALTER TABLE team_events ADD CONSTRAINT team_events_kind_check CHECK (kind IN ('collected', 'saved', 'note', 'signal'));
