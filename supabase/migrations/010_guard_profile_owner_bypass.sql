-- Direct database changes by the project owner (SQL editor / service role, no signed-in web user)
-- may set roles, e.g. to create the first admin. Signed-in non-admins still cannot change
-- their role, approval or facility.
create or replace function public.guard_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;
  if coalesce(public.my_role()::text,'') <> 'admin' then
    new.role := old.role; new.approved := old.approved; new.facility_id := old.facility_id;
    new.username := old.username; new.approved_at := old.approved_at; new.approved_by := old.approved_by;
  elsif new.approved and not old.approved then
    new.approved_at := now(); new.approved_by := auth.uid();
  end if;
  return new;
end $$;
revoke execute on function public.guard_profile() from public, anon, authenticated;
