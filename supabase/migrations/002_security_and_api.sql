-- Na Yong EOC : row level security, realtime, public API

alter table public.tambons enable row level security;
alter table public.vulnerable_groups enable row level security;
alter table public.facilities enable row level security;
alter table public.profiles enable row level security;
alter table public.vulnerable_people enable row level security;
alter table public.import_batches enable row level security;
alter table public.stations enable row level security;
alter table public.readings enable row level security;
alter table public.flood_areas enable row level security;
alter table public.shelters enable row level security;
alter table public.rescue_cases enable row level security;
alter table public.eoc_status enable row level security;
alter table public.audit_log enable row level security;
alter table public.dashboard_ticks enable row level security;

-- public reference / hazard data: everyone may read
create policy read_all on public.tambons for select using (true);
create policy read_all on public.vulnerable_groups for select using (true);
create policy read_all on public.facilities for select using (true);
create policy read_all on public.stations for select using (true);
create policy read_all on public.readings for select using (true);
create policy read_all on public.flood_areas for select using (true);
create policy read_all on public.eoc_status for select using (true);
create policy read_all on public.dashboard_ticks for select using (true);
-- shelters: public sees the table, but contact columns are revoked for anon below
create policy read_all on public.shelters for select using (true);
revoke select on public.shelters from anon;
grant select (id, name, tambon_code, moo, lat, lng, capacity, is_open, occupants, updated_at) on public.shelters to anon;

-- admin writes reference data
create policy admin_write on public.tambons for all to authenticated using (public.my_role() = 'admin') with check (public.my_role() = 'admin');
create policy admin_write on public.vulnerable_groups for all to authenticated using (public.my_role() = 'admin') with check (public.my_role() = 'admin');
create policy admin_write on public.facilities for all to authenticated using (public.my_role() = 'admin') with check (public.my_role() = 'admin');
create policy admin_write on public.stations for all to authenticated using (public.my_role() = 'admin') with check (public.my_role() = 'admin');
create policy admin_write on public.readings for all to authenticated using (public.my_role() = 'admin') with check (public.my_role() = 'admin');
create policy admin_write on public.flood_areas for all to authenticated using (public.my_role() = 'admin') with check (public.my_role() = 'admin');

create policy staff_write on public.shelters for update to authenticated
  using (public.my_role() in ('admin','shelter','executive')) with check (public.my_role() in ('admin','shelter','executive'));
create policy admin_insert on public.shelters for insert to authenticated with check (public.my_role() = 'admin');
create policy admin_delete on public.shelters for delete to authenticated using (public.my_role() = 'admin');

create policy eoc_write on public.eoc_status for update to authenticated
  using (public.my_role() in ('admin','executive')) with check (public.my_role() in ('admin','executive'));

-- profiles
create policy own_read on public.profiles for select to authenticated
  using (user_id = auth.uid() or public.my_role() = 'admin');
create policy own_update on public.profiles for update to authenticated
  using (user_id = auth.uid() or public.my_role() = 'admin')
  with check (public.my_role() = 'admin' or (user_id = auth.uid()));
-- non-admins cannot change their own role / approval / facility
create or replace function public.guard_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(public.my_role()::text,'') <> 'admin' then
    new.role := old.role; new.approved := old.approved; new.facility_id := old.facility_id;
  end if;
  return new;
end $$;
create trigger guard_profile before update on public.profiles for each row execute function public.guard_profile();

-- vulnerable people: personal health data
create policy vp_read on public.vulnerable_people for select to authenticated using (
  public.my_role() in ('admin','executive')
  or (public.my_role() = 'facility' and facility_id = public.my_facility())
  or (public.my_role() = 'field' and exists (select 1 from public.rescue_cases r where r.person_id = vulnerable_people.id))
);
create policy vp_insert on public.vulnerable_people for insert to authenticated with check (
  public.my_role() = 'admin' or (public.my_role() = 'facility' and facility_id = public.my_facility())
);
create policy vp_update on public.vulnerable_people for update to authenticated using (
  public.my_role() = 'admin' or (public.my_role() = 'facility' and facility_id = public.my_facility())
) with check (
  public.my_role() = 'admin' or (public.my_role() = 'facility' and facility_id = public.my_facility())
);
create policy vp_delete on public.vulnerable_people for delete to authenticated using (public.my_role() = 'admin');

create policy ib_rw on public.import_batches for all to authenticated
  using (public.my_role() = 'admin' or facility_id = public.my_facility())
  with check (public.my_role() = 'admin' or facility_id = public.my_facility());

-- rescue cases
create policy rc_read on public.rescue_cases for select to authenticated
  using (public.my_role() is not null);
create policy rc_write on public.rescue_cases for all to authenticated
  using (public.my_role() in ('admin','executive','facility','field','shelter'))
  with check (public.my_role() in ('admin','executive','facility','field','shelter'));

create policy audit_read on public.audit_log for select to authenticated using (public.my_role() = 'admin');

-- ---------- realtime ----------
alter publication supabase_realtime add table public.dashboard_ticks, public.rescue_cases, public.shelters, public.eoc_status, public.readings;

-- ---------- risk logic ----------
-- a station is "alert" when its latest reading reaches its watch value
create or replace view public.station_latest with (security_invoker = true) as
select s.id, s.name, s.kind, s.tambon_code, s.lat, s.lng, s.bank_level, s.watch_value, s.critical_value,
       r.observed_at, r.water_level, r.rain_24h,
       case
         when s.kind = 'water' and r.water_level >= s.critical_value then 'วิกฤต'
         when s.kind = 'water' and r.water_level >= s.watch_value then 'เฝ้าระวัง'
         when s.kind = 'rain'  and r.rain_24h   >= s.critical_value then 'วิกฤต'
         when s.kind = 'rain'  and r.rain_24h   >= s.watch_value then 'เฝ้าระวัง'
         when r.observed_at is null then 'ไม่มีข้อมูล'
         else 'ปกติ' end as status,
       case when s.kind = 'water' and s.bank_level > 0 and r.water_level is not null
            then round(100 * r.water_level / s.bank_level) end as pct_bank
from public.stations s
left join lateral (select * from public.readings x where x.station_id = s.id order by observed_at desc limit 1) r on true;

-- zone per active person: red = within 1 km of an alert station or inside a flood area, yellow = within 5 km
create or replace function public.person_zones()
returns table (person_id uuid, zone text)
language sql stable security definer set search_path = '' as $$
  with alert as (
    select st.geom from public.stations st
    join public.station_latest sl on sl.id = st.id
    where sl.status in ('เฝ้าระวัง','วิกฤต') and st.geom is not null
  )
  select p.id,
    case
      when exists (select 1 from public.flood_areas f where extensions.st_intersects(f.geom, p.geom)) then 'red'
      when exists (select 1 from alert a where extensions.st_dwithin(a.geom, p.geom, 1000)) then 'red'
      when exists (select 1 from alert a where extensions.st_dwithin(a.geom, p.geom, 5000)) then 'yellow'
    end
  from public.vulnerable_people p
  where p.active and p.geom is not null
$$;
revoke execute on function public.person_zones() from anon, public;
grant execute on function public.person_zones() to authenticated;

-- people in risk zones without a rescue case get one automatically (status pending)
create or replace function public.sync_rescue_cases() returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into public.rescue_cases(person_id)
  select person_id from public.person_zones() where zone is not null
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.sync_rescue_cases() from anon, public;
grant execute on function public.sync_rescue_cases() to authenticated;

create or replace function public.sync_rescue_trigger() returns trigger
language plpgsql security definer set search_path = '' as $$
begin perform public.sync_rescue_cases(); return null; end $$;
create trigger readings_sync_rescue after insert or update on public.readings
  for each statement execute function public.sync_rescue_trigger();
create trigger people_sync_rescue after insert or update of lat, lng, active on public.vulnerable_people
  for each statement execute function public.sync_rescue_trigger();
create trigger flood_sync_rescue after insert on public.flood_areas
  for each statement execute function public.sync_rescue_trigger();

-- ---------- public dashboard (aggregates only, no personal data) ----------
create or replace function public.get_public_dashboard(p_tambon text default null)
returns jsonb
language sql stable security definer set search_path = '' as $$
with p as (
  select v.*, z.zone from public.vulnerable_people v
  left join public.person_zones() z on z.person_id = v.id
  where v.active and (p_tambon is null or v.tambon_code = p_tambon)
),
risk as (
  select p.*, coalesce(r.status::text, 'pending') as rstatus
  from p left join public.rescue_cases r on r.person_id = p.id
  where p.zone is not null
)
select jsonb_build_object(
  'generated_at', now(),
  'last_change', (select max(changed_at) from public.dashboard_ticks),
  'eoc', (select to_jsonb(e) - 'set_by' from public.eoc_status e),
  'people_total', (select count(*) from p),
  'people_with_coords', (select count(*) from p where geom is not null),
  'zone', jsonb_build_object(
      'red', (select count(*) from p where zone = 'red'),
      'yellow', (select count(*) from p where zone = 'yellow')),
  'rescue', (select coalesce(jsonb_object_agg(rstatus, n), '{}'::jsonb)
             from (select rstatus, count(*) n from risk group by rstatus) x),
  'by_group', (select coalesce(jsonb_agg(jsonb_build_object('code', g.code, 'name', g.name, 'n', coalesce(c.n,0)) order by coalesce(c.n,0) desc), '[]'::jsonb)
               from public.vulnerable_groups g
               left join (select unnest(groups) code, count(*) n from p group by 1) c on c.code = g.code),
  'by_tambon', (select coalesce(jsonb_agg(jsonb_build_object(
                   'code', t.code, 'name', t.name,
                   'people', (select count(*) from p where p.tambon_code = t.code),
                   'red', (select count(*) from p where p.tambon_code = t.code and zone = 'red'),
                   'yellow', (select count(*) from p where p.tambon_code = t.code and zone = 'yellow'),
                   'helped', (select count(*) from risk where risk.tambon_code = t.code and rstatus in ('helped','to_shelter','at_shelter')),
                   'shelters', (select count(*) from public.shelters s where s.tambon_code = t.code),
                   'shelters_open', (select count(*) from public.shelters s where s.tambon_code = t.code and s.is_open),
                   'capacity', (select coalesce(sum(capacity),0) from public.shelters s where s.tambon_code = t.code),
                   'occupants', (select coalesce(sum(occupants),0) from public.shelters s where s.tambon_code = t.code)
                ) order by t.code), '[]'::jsonb) from public.tambons t),
  'by_facility', (select coalesce(jsonb_agg(x order by (x->>'at_risk')::int desc), '[]'::jsonb) from (
                  select jsonb_build_object('id', f.id, 'name', f.name,
                    'people', count(p.id), 'at_risk', count(p.id) filter (where p.zone is not null)) x
                  from public.facilities f left join p on p.facility_id = f.id group by f.id, f.name) y),
  'shelters', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'tambon_code', tambon_code,
                 'lat', lat, 'lng', lng, 'capacity', capacity, 'is_open', is_open, 'occupants', occupants) order by name), '[]'::jsonb)
               from public.shelters),
  'stations', (select coalesce(jsonb_agg(to_jsonb(s) order by s.kind, s.name), '[]'::jsonb) from public.station_latest s)
)
$$;
grant execute on function public.get_public_dashboard(text) to anon, authenticated;
