-- one ThaiWater station can measure both water level and rain
drop index if exists public.stations_source_code_key;
create unique index stations_source_code_key on public.stations(source, kind, source_code);
