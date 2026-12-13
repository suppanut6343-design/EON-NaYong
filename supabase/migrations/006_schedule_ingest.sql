-- schedule ingest jobs (pg_cron -> pg_net -> Edge Functions)
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- the bearer token is the project's public anon key (edge functions verify it as a JWT)
create or replace function public.call_edge(fn text) returns bigint
language sql security definer set search_path = '' as $$
  select net.http_post(
    url := 'https://idussmlgczmlpmnygzog.supabase.co/functions/v1/' || fn,
    headers := jsonb_build_object('Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImlkdXNzbWxnY3ptbHBtbnlnem9nIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcxMzM4MzcsImV4cCI6MjExMjcwOTgzN30.5uqYGqpbn-VVdaZU7MFIcvlImcXIgYlCyiNt9to6wuY'),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000)
$$;
revoke execute on function public.call_edge(text) from public, anon, authenticated;

select cron.schedule('ingest-thaiwater', '*/15 * * * *', $$select public.call_edge('ingest-thaiwater')$$);
select cron.schedule('ingest-gistda', '7 */3 * * *', $$select public.call_edge('ingest-gistda')$$);
select cron.schedule('trim-ingest-log', '30 3 * * *', $$select public.trim_ingest_log()$$);
