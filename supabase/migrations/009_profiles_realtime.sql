-- live badge for pending sign-ups (realtime respects RLS: only admins receive other users' rows)
alter publication supabase_realtime add table public.profiles;
