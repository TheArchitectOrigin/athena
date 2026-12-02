-- Athena — provenance: which source made each row, through which account, and
-- how it arrived (lib/provenance.ts). Three columns on every table that holds
-- synced, imported or derived data:
--   source_id     a source's storage key ("google_calendar"); NULL when made by hand
--   connector_id  the account it came through; NULL when none, or once that account is removed
--   via           sync | import | email | ask | flow | recipe | manual | extension | share
-- Existing source/provider columns keep their meaning; nothing is renamed.
-- assets already has source_id (0099) and document_exports already has
-- connector_id (0103): only the missing columns are added.
--
-- Backfill only where an old value names one source for certain: day_entries,
-- work_items and identities hold storage keys; document_exports names its
-- provider; a saved item from the browser extension came via the extension;
-- trips, bookings and purchases marked 'manual' were added by hand. Old
-- storage keys are matched against the sources that exist now. Everything
-- else stays NULL.
--
-- Additive and safe to run twice.

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'notes', 'commitments', 'events', 'purchases', 'facts', 'trips', 'trip_bookings', 'reading_items',
    'tracker_points', 'interactions', 'suggestions', 'sensitive_blobs', 'collected_items', 'saved_items',
    'day_entries', 'work_items', 'assets', 'document_exports', 'identities', 'metrics', 'people',
    'organisations', 'projects'
  ] LOOP
    EXECUTE format(
      'ALTER TABLE %I ADD COLUMN IF NOT EXISTS source_id TEXT CONSTRAINT %I CHECK (source_id IS NULL OR source_id ~ %L)',
      t, t || '_source_id_format', '^[a-z_]{2,30}$');
    EXECUTE format(
      'ALTER TABLE %I ADD COLUMN IF NOT EXISTS connector_id UUID CONSTRAINT %I REFERENCES connectors(id) ON DELETE SET NULL',
      t, t || '_connector_id_fkey');
    EXECUTE format(
      'ALTER TABLE %I ADD COLUMN IF NOT EXISTS via TEXT CONSTRAINT %I CHECK (via IS NULL OR via IN '
      '(''sync'', ''import'', ''email'', ''ask'', ''flow'', ''recipe'', ''manual'', ''extension'', ''share''))',
      t, t || '_via_check');
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (source_id) WHERE source_id IS NOT NULL', t || '_source_id_idx', t);
    -- document_exports' own unique index (connector_id, external_id) already serves it.
    IF t <> 'document_exports' THEN
      EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (connector_id) WHERE connector_id IS NOT NULL', t || '_connector_id_idx', t);
    END IF;
  END LOOP;
END
$$;

-- Every source's storage key when this migration was written.
CREATE TEMP TABLE IF NOT EXISTS provenance_known_sources (key TEXT PRIMARY KEY);
INSERT INTO provenance_known_sources (key) SELECT unnest(ARRAY[
  'activepieces', 'airtable', 'amazon', 'amazon_logistics', 'anthropic', 'apple_health', 'apple_maps',
  'apple_music', 'asana', 'atlassian', 'attio', 'bearable', 'bluesky', 'bolt', 'box', 'buildkite', 'calendly',
  'chesscom', 'circleback', 'clickup', 'close', 'coda', 'datadog', 'daylio', 'deezer', 'dhl', 'dpd', 'dropbox',
  'dvla', 'dvsa_mot', 'elevenlabs', 'er_api', 'eventbrite', 'evri', 'facetime', 'fastmail', 'fathom', 'fedex',
  'fellow', 'figma', 'fireflies', 'framer', 'front', 'gemini', 'general', 'github', 'gitlab', 'gmail',
  'goodreads', 'google_calendar', 'google_docs', 'google_maps', 'google_meet', 'google_routes',
  'google_timeline', 'gorgias', 'granola', 'habitify', 'helpscout', 'home_connect', 'hubspot',
  'icloud_calendar', 'icloud_contacts', 'inpost', 'intercom', 'iplayer', 'jellyfin', 'krisp', 'lastfm',
  'letterboxd', 'lichess', 'linear', 'listenbrainz', 'loom', 'loop', 'make', 'maptiler', 'mastodon', 'meta',
  'microsoft_teams', 'miro', 'missive', 'monday', 'monzo', 'musicbrainz', 'national_rail', 'neon', 'netflix',
  'netlify', 'netlify_ai', 'nominatim', 'notion', 'octopus', 'ollama', 'onedrive', 'open_meteo', 'openai',
  'openlibrary', 'openrouter', 'opensky', 'openstreetmap', 'otter', 'oura', 'outlook_calendar', 'outlook_mail',
  'overcast', 'parcelforce', 'plex', 'polar', 'posthog', 'raindrop', 'readai', 'readwise', 'readwise_reader',
  'reddit', 'royal_mail', 'sentry', 'slack', 'spotify', 'stadia', 'starling', 'steam', 'strava', 'supabase',
  'swarm', 'tfl', 'themoviedb', 'tldv', 'todoist', 'trakt', 'trello', 'tripit', 'uber', 'ups', 'usps', 'vimeo',
  'web_search', 'webex', 'whereby', 'whoop', 'withings', 'youtube', 'zapier', 'zoom'
]) ON CONFLICT DO NOTHING;

UPDATE day_entries SET source_id = source
 WHERE source_id IS NULL AND source IN (SELECT key FROM provenance_known_sources);

UPDATE work_items SET source_id = source
 WHERE source_id IS NULL AND source IN (SELECT key FROM provenance_known_sources);

UPDATE identities SET source_id = source
 WHERE source_id IS NULL AND source IS NOT NULL AND source IN (SELECT key FROM provenance_known_sources);

UPDATE document_exports SET source_id = replace(provider, '-', '_')
 WHERE source_id IS NULL AND replace(provider, '-', '_') IN (SELECT key FROM provenance_known_sources);

UPDATE saved_items SET via = 'extension' WHERE via IS NULL AND source = 'extension';

UPDATE trips SET via = 'manual' WHERE via IS NULL AND source = 'manual';
UPDATE trip_bookings SET via = 'manual' WHERE via IS NULL AND source = 'manual';
UPDATE purchases SET via = 'manual' WHERE via IS NULL AND source = 'manual';

DROP TABLE IF EXISTS provenance_known_sources;
