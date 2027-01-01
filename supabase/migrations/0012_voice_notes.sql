-- Voice notes inside typed notes. Run after 0011 in the Supabase SQL editor.
-- Safe to run more than once. Changes no existing note or file.
--
-- A recording is a file of its note, like a picture, so all it needs is that
-- storage takes sound.

update storage.buckets
set allowed_mime_types = array[
  'image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif',
  'application/pdf',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/ogg', 'audio/wav', 'audio/aac', 'audio/flac']
where id = 'files';
