-- Na Yong EOC : username sign-in, requested role, terms consent

alter table public.profiles
  add column if not exists username text,
  add column if not exists requested_role public.app_role,
  add column if not exists agreed_at timestamptz,
  add column if not exists approved_at timestamptz,
  add column if not exists approved_by uuid;
create unique index if not exists profiles_username_key on public.profiles (lower(username));
alter table public.profiles drop constraint if exists profiles_username_format;
alter table public.profiles add constraint profiles_username_format
  check (username is null or username ~ '^[a-z0-9_.]{3,30}$');

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  u text := lower(nullif(m->>'username', ''));
  r text := m->>'requested_role';
begin
  if u is not null and u !~ '^[a-z0-9_.]{3,30}$' then u := null; end if;
  if u is not null and exists (select 1 from public.profiles p where lower(p.username) = u) then u := null; end if;
  if r not in ('executive','facility','field','shelter') then r := 'facility'; end if;  -- nobody can ask to be admin
  insert into public.profiles (user_id, full_name, phone, facility_id, username, role, requested_role, agreed_at)
  values (new.id, m->>'full_name', m->>'phone',
          (select f.id from public.facilities f where f.id = nullif(m->>'facility_id','')),
          u, r::public.app_role, r::public.app_role,
          case when (m->>'agreed')::boolean then now() end);
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- record who approved, and keep non-admins from changing role/approval/facility (replaces 002 version)
create or replace function public.guard_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(public.my_role()::text,'') <> 'admin' then
    new.role := old.role; new.approved := old.approved; new.facility_id := old.facility_id;
    new.username := old.username; new.approved_at := old.approved_at; new.approved_by := old.approved_by;
  elsif new.approved and not old.approved then
    new.approved_at := now(); new.approved_by := auth.uid();
  end if;
  return new;
end $$;
revoke execute on function public.guard_profile() from public, anon, authenticated;

create or replace function public.username_available(p_username text) returns boolean
language sql stable security definer set search_path = '' as $$
  select lower(p_username) ~ '^[a-z0-9_.]{3,30}$'
     and not exists (select 1 from public.profiles where lower(username) = lower(p_username))
$$;
grant execute on function public.username_available(text) to anon, authenticated;

-- admin: list accounts with their sign-in email (admins only)
create or replace function public.admin_list_users()
returns table (user_id uuid, email text, email_confirmed boolean, last_sign_in timestamptz, full_name text, phone text,
               username text, role public.app_role, requested_role public.app_role, facility_id text,
               approved boolean, approved_at timestamptz, agreed_at timestamptz, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(public.my_role()::text,'') <> 'admin' then raise exception 'admin only'; end if;
  return query
    select p.user_id, u.email::text, u.email_confirmed_at is not null, u.last_sign_in_at, p.full_name, p.phone,
           p.username, p.role, p.requested_role, p.facility_id, p.approved, p.approved_at, p.agreed_at, p.created_at
    from public.profiles p join auth.users u on u.id = p.user_id
    order by p.approved, p.created_at desc;
end $$;
revoke execute on function public.admin_list_users() from public, anon;
grant execute on function public.admin_list_users() to authenticated;
