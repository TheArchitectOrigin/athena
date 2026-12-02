-- Athena — a person's chat handles as one kind of identity (lib/capabilities/chat.ts).
--
-- identities.source names a chat handle's service by its storage key, so a
-- handle is (kind 'chat', source, value) and any chat service can have
-- them. New handles are saved that way. A handle saved before this kept its
-- service's storage key as its kind ('slack'); it keeps it, and gets the
-- same key in source, so it reads as a chat handle and its blind index
-- still matches. Nothing is removed or renamed.
--
-- Mirrored at db/schema.sql. Safe to run twice.

ALTER TABLE identities ADD COLUMN IF NOT EXISTS source TEXT;

UPDATE identities SET source = kind
 WHERE source IS NULL AND kind NOT IN ('email', 'phone', 'chat', 'alias', 'other');

-- The kinds Athena knows have no source; a chat handle, or one saved under its service's key, has one.
ALTER TABLE identities DROP CONSTRAINT IF EXISTS identities_kind_check;
ALTER TABLE identities ADD CONSTRAINT identities_kind_check CHECK (
  (kind IN ('email', 'phone', 'alias', 'other') AND source IS NULL)
  OR (kind NOT IN ('email', 'phone', 'alias', 'other') AND source IS NOT NULL AND source ~ '^[a-z_]{2,30}$')
);

CREATE INDEX IF NOT EXISTS identities_source_bidx_idx ON identities (source, value_bidx) WHERE source IS NOT NULL;
