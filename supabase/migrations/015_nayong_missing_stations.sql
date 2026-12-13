-- See migration applied 2026-12-13: adds Na Yong stations missing from ThaiWater's live feed
-- (water level: ฝายคลองนางน้อย, บ้านท่าปาบ X.230; rain: ขป.3 บ้านน้ำราบ, รร.บ้านคลองลำปริง)
-- with their last published values, and redefines station_latest: stale after 6 hours,
-- situation_level and below_bank columns, ThaiWater situation 4/5 = watch/critical.
insert into public.stations(id, name, kind, source, source_code, amphoe, province_code, lat, lng, bank_level, auto) values
 ('TW-water-1317009', 'ฝายคลองนางน้อย', 'water', 'ThaiWater', '1317009', 'นาโยง', '92', 7.549089, 99.726822, 36.00, true),
 ('TW-water-1317010', 'บ้านท่าปาบ(X.230)', 'water', 'ThaiWater', '1317010', 'นาโยง', '92', 7.565272, 99.686577, 23.50, true)
on conflict (id) do nothing;
insert into public.stations(id, name, kind, source, amphoe, province_code, watch_value, critical_value) values
 ('NY-rain-kp3', 'หน่วยพิทักษ์อุทยานแห่งชาติที่ ขป.3 (บ้านน้ำราบ)', 'rain', 'ThaiWater', 'นาโยง', '92', 35, 90),
 ('NY-rain-lampring', 'โรงเรียนบ้านคลองลำปริง', 'rain', 'ThaiWater', 'นาโยง', '92', 35, 90)
on conflict (id) do nothing;
insert into public.readings(station_id, observed_at, water_level, rain_24h, situation_level) values
 ('TW-water-1317009', '2026-10-19 18:05+07', 28.32, null, 4),
 ('TW-water-1317010', '2026-10-19 18:05+07', 20.25, null, 2),
 ('NY-rain-kp3', '2026-10-03 08:00+07', null, 43.8, null),
 ('NY-rain-lampring', '2026-12-07 08:00+07', null, 0.0, null)
on conflict (station_id, observed_at) do nothing;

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
       watch_value, critical_value, watch_pct, critical_pct, observed_at, water_level, rain_24h, situation_level,
       round(pct) as pct_bank,
       case when kind = 'water' and water_level is not null and bank_level is not null then round(bank_level - water_level, 2) end as below_bank,
       (observed_at is null or observed_at < now() - interval '6 hours') as stale,
       case
         when observed_at is null then 'ไม่มีข้อมูล'
         when observed_at < now() - interval '6 hours' then 'ข้อมูลเก่า'
         when kind = 'water' and (water_level >= critical_value or pct >= critical_pct or situation_level = 5) then 'วิกฤต'
         when kind = 'water' and (water_level >= watch_value or pct >= watch_pct or situation_level = 4) then 'เฝ้าระวัง'
         when kind = 'rain' and rain_24h >= critical_value then 'วิกฤต'
         when kind = 'rain' and rain_24h >= watch_value then 'เฝ้าระวัง'
         else 'ปกติ' end as status
from x;
