-- overpass-api.de bans shared cloud IPs (Supabase), so map layers are loaded from the admin's browser
select cron.unschedule('ingest-osm');

create or replace function public.ingest_map_layer(p_layer text, p_features jsonb, p_append boolean default false)
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if auth.uid() is not null and coalesce(public.my_role()::text,'') <> 'admin' then raise exception 'admin only'; end if;
  if not p_append then delete from public.map_features where layer = p_layer; end if;
  insert into public.map_features(id, layer, kind, name, geom)
  select f->>'id', p_layer, f->>'kind', f->>'name',
         extensions.st_multi(extensions.st_setsrid(extensions.st_geomfromgeojson(
           jsonb_build_object('type','MultiLineString','coordinates', f->'lines')::text), 4326))
  from jsonb_array_elements(p_features) f
  where jsonb_array_length(f->'lines') > 0
  on conflict (id) do nothing;
  get diagnostics n = row_count;
  insert into public.dashboard_ticks(topic, changed_at) values ('map_features', now())
    on conflict (topic) do update set changed_at = now();
  return n;
end $$;
revoke execute on function public.ingest_map_layer(text, jsonb, boolean) from public, anon;
grant execute on function public.ingest_map_layer(text, jsonb, boolean) to authenticated, service_role;

create or replace function public.map_layer_counts()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(layer, jsonb_build_object('n', n, 'updated_at', u)), '{}'::jsonb)
  from (select layer, count(*) n, max(updated_at) u from public.map_features group by layer) x
$$;
grant execute on function public.map_layer_counts() to anon, authenticated;
