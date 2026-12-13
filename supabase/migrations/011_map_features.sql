-- Na Yong EOC : waterways and administrative boundaries from OpenStreetMap (© OpenStreetMap contributors, ODbL)
create table if not exists public.map_features (
  id text primary key,                  -- e.g. 'w123' (way) or 'r456' (relation)
  layer text not null check (layer in ('waterway','amphoe','tambon')),
  kind text,                            -- river / canal / stream / drain …
  name text,
  geom extensions.geometry(MultiLineString, 4326) not null,
  updated_at timestamptz not null default now()
);
create index if not exists map_features_layer_idx on public.map_features(layer);
alter table public.map_features enable row level security;
create policy read_all on public.map_features for select using (true);

-- replace one layer with fresh features: [{id, kind, name, lines:[[[lng,lat],...],...]}]
create or replace function public.ingest_map_layer(p_layer text, p_features jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  delete from public.map_features where layer = p_layer;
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
revoke execute on function public.ingest_map_layer(text, jsonb) from public, anon, authenticated;
grant execute on function public.ingest_map_layer(text, jsonb) to service_role;

-- simplified GeoJSON for the map (≈20 m tolerance keeps it small); flow direction = line direction
create or replace function public.get_map_layer(p_layer text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('type','FeatureCollection','features', coalesce(jsonb_agg(jsonb_build_object(
    'type','Feature',
    'properties', jsonb_build_object('id', id, 'kind', kind, 'name', name,
                    'km', round((extensions.st_length(geom::extensions.geography) / 1000)::numeric, 1)),
    'geometry', extensions.st_asgeojson(extensions.st_simplify(geom, 0.0002), 5)::jsonb)), '[]'::jsonb))
  from public.map_features where layer = p_layer
$$;
grant execute on function public.get_map_layer(text) to anon, authenticated;
