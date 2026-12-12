-- READ-ONLY preservation checks. Run in the Supabase SQL editor.
-- This script does not modify, lock, delete, or export any data.
select
  (select count(*) from public.chat_messages) as total_messages,
  (select count(*) from public.chat_messages where timestamp is null) as null_timestamps,
  (select count(*) from public.chat_messages where sender not in ('faizan','habiba')) as unexpected_senders,
  (select count(*) from public.chat_messages where type not in ('text','image','voice','video','sticker','gif','file')) as unexpected_types,
  (select min(timestamp) from public.chat_messages) as oldest_timestamp,
  (select max(timestamp) from public.chat_messages) as newest_timestamp,
  (select count(*) from storage.objects where bucket_id='chat-media') as chat_media_objects,
  (select count(*) from storage.objects where bucket_id='music') as music_objects,
  (select count(*) from public.chat_settings) as chat_settings_rows;

-- Breakdown to compare before/after any migration.
select type, count(*) as message_count
from public.chat_messages
group by type
order by type;

-- Sender breakdown.
select sender, count(*) as message_count
from public.chat_messages
group by sender
order by sender;
