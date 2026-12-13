create or replace function public.log_ingest_ok(p_source text, p_count int, p_message text)
returns void language sql security definer set search_path = '' as $$
  insert into public.ingest_log(source, ok, readings, message) values (p_source, true, p_count, left(p_message, 500));
$$;
revoke execute on function public.log_ingest_ok(text, int, text) from public, anon, authenticated;
grant execute on function public.log_ingest_ok(text, int, text) to service_role;
