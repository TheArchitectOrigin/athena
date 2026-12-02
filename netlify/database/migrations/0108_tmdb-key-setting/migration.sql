-- Athena — TMDB's key becomes its source's own setting: kept with every other
-- source's settings (netlify/lib/source-settings.ts) and set in Settings →
-- Maps and artwork or on TMDB's page under Services.
--
-- A kept TMDB key is copied from the `maps-art` row into `source:themoviedb`.
-- The key stays sealed as it was; the server opens it with its old context
-- once and seals it again for its new place. A key TMDB had refused is noted
-- as the source's problem. The old row is left as it is.
--
-- Data only: no table changes, so nothing to mirror in db/schema.sql. Safe to
-- run twice: a source row that's there is left alone.

INSERT INTO settings (key, value)
SELECT 'source:themoviedb',
       jsonb_build_object(
         'values', '{}'::jsonb,
         'secrets', jsonb_build_object('api_key', value #> '{tmdb,key}'),
         'state', jsonb_strip_nulls(jsonb_build_object(
           'problem', CASE WHEN value #>> '{tmdb,status}' = 'rejected' THEN 'bad_key' END,
           'refused_at', CASE WHEN value #>> '{tmdb,status}' = 'rejected' THEN value #> '{tmdb,checked_at}' END,
           'connected_at', value #> '{tmdb,added_at}',
           'checked_at', value #> '{tmdb,checked_at}'
         ))
       )
  FROM settings
 WHERE key = 'maps-art'
   AND jsonb_typeof(value #> '{tmdb,key}') = 'string' AND value #>> '{tmdb,key}' <> ''
ON CONFLICT (key) DO NOTHING;
