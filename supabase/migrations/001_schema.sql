-- Na Yong EOC : schema
create extension if not exists postgis with schema extensions;

-- ---------- reference ----------
create table public.tambons (
  code text primary key,           -- รหัสตำบล 6 หลัก
  name text not null
);

create table public.vulnerable_groups (
  code text primary key,
  name text not null,
  priority int not null default 5  -- 1 = อพยพก่อน
);

create table public.facilities (
  id text primary key,             -- รหัสหน่วยบริการ (hcode 5 หลัก)
  name text not null,
  type text not null default 'รพ.สต.',
  tambon_code text references public.tambons(code),
  lat double precision,
  lng double precision,
  phone text,
  geom extensions.geography(Point,4326) generated always as (
    case when lat is null or lng is null then null
    else extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography end
  ) stored
);

-- ---------- users ----------
create type public.app_role as enum ('admin','executive','facility','field','shelter');

create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  phone text,
  role public.app_role not null default 'facility',
  facility_id text references public.facilities(id),
  approved boolean not null default false,
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id, full_name, phone, facility_id)
  values (new.id,
          new.raw_user_meta_data->>'full_name',
          new.raw_user_meta_data->>'phone',
          (select f.id from public.facilities f where f.id = nullif(new.raw_user_meta_data->>'facility_id','')));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- helpers (security definer so RLS policies can read profiles)
create or replace function public.my_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select role from public.profiles where user_id = auth.uid() and approved
$$;
create or replace function public.my_facility() returns text
language sql stable security definer set search_path = '' as $$
  select facility_id from public.profiles where user_id = auth.uid() and approved
$$;

-- ---------- registry ----------
create table public.vulnerable_people (
  id uuid primary key default gen_random_uuid(),
  facility_id text not null references public.facilities(id),
  ref_code text not null,          -- HN หรือรหัสภายในของหน่วยบริการ (ห้ามใช้เลขบัตรประชาชน)
  prefix text,
  first_name text not null,
  last_name text,
  sex text check (sex in ('ชาย','หญิง')),
  age int check (age between 0 and 130),
  house_no text,
  moo int check (moo between 1 and 30),
  tambon_code text not null references public.tambons(code),
  groups text[] not null default '{}',
  caregiver_name text,
  phone text,
  lat double precision check (lat between 5 and 21),
  lng double precision check (lng between 97 and 106),
  note text,
  active boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid(),
  geom extensions.geography(Point,4326) generated always as (
    case when lat is null or lng is null then null
    else extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography end
  ) stored,
  unique (facility_id, ref_code)
);
create index on public.vulnerable_people using gist (geom);
create index on public.vulnerable_people (tambon_code);

create table public.import_batches (
  id bigserial primary key,
  facility_id text references public.facilities(id),
  file_name text,
  row_count int,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

-- ---------- hazards ----------
create table public.stations (
  id text primary key,
  name text not null,
  kind text not null check (kind in ('water','rain')),
  source text default 'ThaiWater',
  source_code text,                 -- รหัสสถานีในระบบต้นทาง
  tambon_code text references public.tambons(code),
  lat double precision,
  lng double precision,
  bank_level numeric,               -- ระดับตลิ่ง (ม.รทก.)
  watch_value numeric,              -- น้ำ: ระดับเฝ้าระวัง (ม.) / ฝน: มม.24ชม.
  critical_value numeric,           -- น้ำ: ระดับวิกฤต / ฝน: มม.24ชม.
  geom extensions.geography(Point,4326) generated always as (
    case when lat is null or lng is null then null
    else extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography end
  ) stored
);

create table public.readings (
  id bigserial primary key,
  station_id text not null references public.stations(id) on delete cascade,
  observed_at timestamptz not null,
  water_level numeric,
  rain_24h numeric,
  unique (station_id, observed_at)
);
create index on public.readings (station_id, observed_at desc);

create table public.flood_areas (     -- พื้นที่น้ำท่วมจริง (GISTDA)
  id bigserial primary key,
  source text default 'GISTDA',
  observed_at timestamptz not null default now(),
  geom extensions.geography(MultiPolygon,4326) not null
);
create index on public.flood_areas using gist (geom);

-- ---------- response ----------
create table public.shelters (
  id bigserial primary key,
  name text not null,
  tambon_code text references public.tambons(code),
  moo int,
  lat double precision,
  lng double precision,
  capacity int not null default 0,
  is_open boolean not null default false,
  occupants int not null default 0 check (occupants >= 0),
  contact_name text,
  contact_phone text,
  updated_at timestamptz not null default now()
);

create type public.rescue_status as enum ('pending','helped','unable','to_shelter','at_shelter');

create table public.rescue_cases (
  person_id uuid primary key references public.vulnerable_people(id) on delete cascade,
  status public.rescue_status not null default 'pending',
  shelter_id bigint references public.shelters(id),
  team text,
  note text,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);

create table public.eoc_status (
  id int primary key default 1 check (id = 1),
  is_open boolean not null default false,
  level text not null default 'ปกติ' check (level in ('ปกติ','เฝ้าระวัง','เตือนภัย','วิกฤต')),
  note text,
  set_by uuid,
  set_at timestamptz not null default now()
);

create table public.audit_log (
  id bigserial primary key,
  table_name text, action text, row_id text,
  actor uuid default auth.uid(),
  at timestamptz not null default now()
);

-- tick table: public clients subscribe to this and refetch aggregates (no personal data)
create table public.dashboard_ticks (
  topic text primary key,
  changed_at timestamptz not null default now()
);

create or replace function public.touch_tick() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.dashboard_ticks(topic, changed_at) values (tg_table_name, now())
  on conflict (topic) do update set changed_at = now();
  if tg_table_name in ('vulnerable_people','rescue_cases','shelters','eoc_status') then
    insert into public.audit_log(table_name, action) values (tg_table_name, tg_op);
  end if;
  return null;
end $$;

do $$ declare t text; begin
  foreach t in array array['vulnerable_people','rescue_cases','shelters','eoc_status','readings','stations','flood_areas']
  loop execute format('create trigger %I_tick after insert or update or delete on public.%I for each statement execute function public.touch_tick()', t, t); end loop;
end $$;
