-- chunked loading of map layers
drop function if exists public.ingest_map_layer(text, jsonb);
create or replace function public.ingest_map_layer(p_layer text, p_features jsonb, p_append boolean default false)
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not p_append then delete from public.map_features where layer = p_layer; end if;
  insert into public.map_features(id, layer, kind, name, geom)
  select f->>'id', p_layer, f->>'kind', f->>'name',
         extensions.st_multi(extensions.st_setsrid(extensions.st_geomfromgeojson(
           jsonb_build_object('type','MultiLineString','coordinates', f->'lines')::text), 4326))
  from jsonb_array_elements(p_features) f
  where jsonb_array_length(f->'lines') > 0
  on conflict (id) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.ingest_map_layer(text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.ingest_map_layer(text, jsonb, boolean) to service_role;
