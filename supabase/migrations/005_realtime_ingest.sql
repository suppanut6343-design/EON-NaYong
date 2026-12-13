-- Na Yong EOC : automatic ThaiWater / GISTDA ingest, station thresholds

-- placeholder stations from 003 are replaced by real ThaiWater stations
delete from public.stations where id in ('W-NANGNOI','R-NAYONG-NP')
  and not exists (select 1 from public.readings r where r.station_id = stations.id);

alter table public.stations
  add column if not exists ground_level numeric,          -- ระดับท้องน้ำ (ม.รทก.)
  add column if not exists amphoe text,
  add column if not exists province_code text,
  add column if not exists watch_pct numeric default 80,  -- น้ำ: % ความจุลำน้ำ ที่เริ่มเฝ้าระวัง
  add column if not exists critical_pct numeric default 100, -- น้ำ: % ที่ถือว่าวิกฤต (ล้นตลิ่ง)
  add column if not exists auto boolean not null default false,
  add column if not exists last_seen timestamptz;
create unique index if not exists stations_source_code_key on public.stations(source, kind, source_code);

alter table public.readings
  add column if not exists pct numeric,              -- storage_percent ของ ThaiWater
  add column if not exists situation_level int;

create table if not exists public.ingest_log (
  id bigserial primary key,
  source text not null,
  ran_at timestamptz not null default now(),
  ok boolean not null,
  stations int,
  readings int,
  message text
);
alter table public.ingest_log enable row level security;
create policy read_all on public.ingest_log for select using (true);
alter publication supabase_realtime add table public.ingest_log;

-- ---------- station status ----------
drop view if exists public.station_latest;
create view public.station_latest with (security_invoker = true) as
with x as (
  select s.*, r.observed_at, r.water_level, r.rain_24h, r.situation_level,
    coalesce(r.pct,
      case when s.kind = 'water' and r.water_level is not null and s.bank_level > s.ground_level
           then 100 * (r.water_level - s.ground_level) / (s.bank_level - s.ground_level) end) as pct
  from public.stations s
  left join lateral (select * from public.readings y where y.station_id = s.id order by observed_at desc limit 1) r on true
)
select id, name, kind, source, source_code, tambon_code, amphoe, lat, lng, bank_level, ground_level,
       watch_value, critical_value, watch_pct, critical_pct, observed_at, water_level, rain_24h,
       round(pct) as pct_bank,
       case
         when observed_at is null then 'ไม่มีข้อมูล'
         when observed_at < now() - interval '2 days' then 'ข้อมูลเก่า'
         when kind = 'water' and (water_level >= critical_value or pct >= critical_pct) then 'วิกฤต'
         when kind = 'water' and (water_level >= watch_value or pct >= watch_pct) then 'เฝ้าระวัง'
         when kind = 'rain' and rain_24h >= critical_value then 'วิกฤต'
         when kind = 'rain' and rain_24h >= watch_value then 'เฝ้าระวัง'
         else 'ปกติ' end as status
from x;

-- ---------- ThaiWater ingest (called by the edge function with the service role) ----------
create or replace function public.ingest_thaiwater(p_items jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare it jsonb; sid text; n_st int := 0; n_rd int := 0; k int;
begin
  for it in select * from jsonb_array_elements(p_items) loop
    sid := 'TW-' || (it->>'kind') || '-' || (it->>'code');
    insert into public.stations(id, name, kind, source, source_code, amphoe, province_code, lat, lng,
                                bank_level, ground_level, watch_value, critical_value, auto, last_seen)
    values (sid, it->>'name', it->>'kind', 'ThaiWater', it->>'code', it->>'amphoe', it->>'province_code',
            (it->>'lat')::float8, (it->>'lng')::float8,
            nullif(it->>'bank','')::numeric, nullif(it->>'ground','')::numeric,
            case when it->>'kind' = 'rain' then 35 end,   -- ฝนตกหนัก (กรมอุตุนิยมวิทยา: 35.1–90 มม.)
            case when it->>'kind' = 'rain' then 90 end,   -- ฝนตกหนักมาก (>90 มม.)
            true, now())
    on conflict (id) do update set
      name = excluded.name, amphoe = excluded.amphoe, lat = excluded.lat, lng = excluded.lng,
      bank_level = coalesce(excluded.bank_level, public.stations.bank_level),
      ground_level = coalesce(excluded.ground_level, public.stations.ground_level),
      last_seen = now();                                 -- thresholds edited by admins are kept
    n_st := n_st + 1;
    if it->>'observed_at' is not null and (it ? 'value') and it->>'value' <> '' then
      insert into public.readings(station_id, observed_at, water_level, rain_24h, pct, situation_level)
      values (sid, (it->>'observed_at')::timestamptz,
              case when it->>'kind' = 'water' then (it->>'value')::numeric end,
              case when it->>'kind' = 'rain'  then (it->>'value')::numeric end,
              nullif(it->>'pct','')::numeric, nullif(it->>'situation','')::int)
      on conflict (station_id, observed_at) do nothing;
      get diagnostics k = row_count; n_rd := n_rd + k;
    end if;
  end loop;
  insert into public.ingest_log(source, ok, stations, readings, message)
  values ('ThaiWater', true, n_st, n_rd, null);
  delete from public.readings where observed_at < now() - interval '120 days';
  return jsonb_build_object('stations', n_st, 'readings', n_rd);
end $$;

-- ---------- GISTDA flood extent ingest ----------
create or replace function public.ingest_flood(p_source text, p_geoms jsonb, p_message text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare g jsonb; n int := 0;
begin
  delete from public.flood_areas where source = p_source;
  for g in select * from jsonb_array_elements(p_geoms) loop
    begin
      insert into public.flood_areas(source, observed_at, geom)
      values (p_source, coalesce((g->>'observed_at')::timestamptz, now()),
              extensions.st_multi(extensions.st_collectionextract(
                extensions.st_makevalid(extensions.st_setsrid(extensions.st_geomfromgeojson((g->'geometry')::text), 4326)), 3))::extensions.geography);
      n := n + 1;
    exception when others then null;  -- skip geometries that are not polygons
    end;
  end loop;
  insert into public.ingest_log(source, ok, stations, readings, message) values (p_source, true, null, n, p_message);
  perform public.sync_rescue_cases();
  return jsonb_build_object('areas', n);
end $$;

create or replace function public.log_ingest_error(p_source text, p_message text)
returns void language sql security definer set search_path = '' as $$
  insert into public.ingest_log(source, ok, message) values (p_source, false, left(p_message, 500));
$$;

revoke execute on function public.ingest_thaiwater(jsonb) from public, anon, authenticated;
revoke execute on function public.ingest_flood(text, jsonb, text) from public, anon, authenticated;
revoke execute on function public.log_ingest_error(text, text) from public, anon, authenticated;
grant execute on function public.ingest_thaiwater(jsonb) to service_role;
grant execute on function public.ingest_flood(text, jsonb, text) to service_role;
grant execute on function public.log_ingest_error(text, text) to service_role;

-- ---------- public flood layer for the map ----------
create or replace function public.get_flood_geojson()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('type', 'FeatureCollection', 'features', coalesce(jsonb_agg(jsonb_build_object(
    'type', 'Feature',
    'properties', jsonb_build_object('source', source, 'observed_at', observed_at),
    'geometry', extensions.st_asgeojson(geom::extensions.geometry, 6)::jsonb)), '[]'::jsonb))
  from public.flood_areas where observed_at > now() - interval '7 days'
$$;
grant execute on function public.get_flood_geojson() to anon, authenticated;

-- ---------- dashboard additions: ingest status + flood exposure ----------
create or replace function public.get_ingest_status()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'thaiwater', (select to_jsonb(l) from public.ingest_log l where source = 'ThaiWater' order by ran_at desc limit 1),
    'thaiwater_ok', (select max(ran_at) from public.ingest_log where source = 'ThaiWater' and ok),
    'gistda', (select to_jsonb(l) from public.ingest_log l where source = 'GISTDA' order by ran_at desc limit 1),
    'flood_areas', (select count(*) from public.flood_areas where observed_at > now() - interval '7 days'),
    'people_in_flood', (select count(*) from public.vulnerable_people p where p.active and exists
        (select 1 from public.flood_areas f where f.observed_at > now() - interval '7 days'
           and extensions.st_intersects(f.geom, p.geom))))
$$;
grant execute on function public.get_ingest_status() to anon, authenticated;

-- keep the log small
create or replace function public.trim_ingest_log() returns void language sql security definer set search_path = '' as $$
  delete from public.ingest_log where ran_at < now() - interval '14 days';
$$;
revoke execute on function public.trim_ingest_log() from public, anon, authenticated;
