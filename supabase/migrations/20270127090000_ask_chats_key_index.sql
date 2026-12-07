-- The index under ask_chats' key to members starts with the key's own
-- columns, in the key's order (rule 10, docs/standards/database.md).
--
-- Supabase's linter 0001 on the live database counted the key as having no
-- index: the index named the same two columns, but user_id first. It holds
-- the same columns, so my_ask_chats (one house, your own chats, newest
-- first) reads it just as before.

drop index public.ask_chats_user_id_house_id_updated_at_idx;

create index ask_chats_house_id_user_id_updated_at_idx
  on public.ask_chats (house_id, user_id, updated_at desc);
