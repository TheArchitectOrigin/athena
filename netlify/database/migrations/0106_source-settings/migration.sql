-- Athena — ElevenLabs becomes a source whose settings live with every other
-- source's (netlify/lib/source-settings.ts), and the voice services get a
-- choice of source each (Settings → Services).
--
-- A connected ElevenLabs key, voice and status are copied from the old
-- `elevenlabs` settings row into `source:elevenlabs`. The key stays sealed as
-- it was; the server opens it with its old context once and seals it again
-- for its new place. The owner's choices carry over: ElevenLabs speaks and
-- listens, and the Gemini backup (on unless it was switched off) becomes
-- Netlify AI Gateway as listening's backup. The old row is left as it is.
--
-- Data only: no table changes, so nothing to mirror in db/schema.sql. Safe to
-- run twice: neither row is written when it's already there.

INSERT INTO settings (key, value)
SELECT 'source:elevenlabs',
       jsonb_build_object(
         'values', CASE WHEN value #>> '{voice,id}' IS NOT NULL THEN jsonb_build_object('voice', value #> '{voice,id}') ELSE '{}'::jsonb END,
         'secrets', jsonb_build_object('api_key', value -> 'key'),
         'state', jsonb_strip_nulls(jsonb_build_object(
           'labels', jsonb_build_object('voice', value #> '{voice,name}'),
           'problem', CASE WHEN value ->> 'status' = 'key_rejected' THEN 'bad_key' END,
           'connected_at', value -> 'connected_at',
           'checked_at', value -> 'checked_at'
         ))
       )
  FROM settings
 WHERE key = 'elevenlabs' AND jsonb_typeof(value -> 'key') = 'string' AND value ->> 'key' <> ''
ON CONFLICT (key) DO NOTHING;

INSERT INTO settings (key, value)
SELECT 'services',
       jsonb_build_object(
         'voice.speak', jsonb_build_object('use', 'elevenlabs'),
         'voice.listen', jsonb_build_object('use', 'elevenlabs', 'backup', CASE WHEN value -> 'gemini_backup' = 'false'::jsonb THEN 'null'::jsonb ELSE '"netlify-ai"'::jsonb END)
       )
  FROM settings
 WHERE key = 'elevenlabs' AND jsonb_typeof(value -> 'key') = 'string' AND value ->> 'key' <> ''
ON CONFLICT (key) DO NOTHING;
