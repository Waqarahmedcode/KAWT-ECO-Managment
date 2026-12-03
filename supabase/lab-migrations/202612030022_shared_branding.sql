-- One public-facing logo and website address, managed only by administrators.
-- Keep the small image in PostgreSQL so filesystem snapshots and hosting
-- rebuilds cannot lose an uploaded logo. No new storage credential is needed.
create table public.kawt_branding (
 id boolean primary key default true check(id),
 website_url text not null default '' check(length(website_url)<=2048),
 logo_data bytea,
 logo_mime text check(logo_mime in ('image/png','image/jpeg')),
 revision integer not null default 0 check(revision>=0),
 updated_by uuid references public.profiles(id),
 updated_at timestamptz not null default now(),
 check((logo_data is null and logo_mime is null) or (logo_data is not null and logo_mime is not null and octet_length(logo_data) between 1 and 1048576))
);
insert into public.kawt_branding(id) values(true);
alter table public.kawt_branding enable row level security;
revoke all on public.kawt_branding from anon,authenticated;
grant select,update on public.kawt_branding to authenticated;
create policy kawt_branding_admin_read on public.kawt_branding for select to authenticated using(public.has_role(array['admin']::public.app_role[]));
create policy kawt_branding_admin_update on public.kawt_branding for update to authenticated using(public.has_role(array['admin']::public.app_role[])) with check(public.has_role(array['admin']::public.app_role[]));

create function public.kawt_branding_stamp() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 new.revision=old.revision+1;new.updated_by=auth.uid();new.updated_at=clock_timestamp();
 insert into public.audit_log(actor_id,event_name,entity,entity_id,details)
 values(auth.uid(),'branding_updated','kawt_branding','main',jsonb_build_object('revision',new.revision,'website_url',new.website_url,'logo_changed',new.logo_data is distinct from old.logo_data));
 return new;
end $$;
revoke all on function public.kawt_branding_stamp() from public;
create trigger kawt_branding_stamp before update on public.kawt_branding for each row execute function public.kawt_branding_stamp();
