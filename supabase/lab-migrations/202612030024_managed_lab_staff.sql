-- Named, administrator-managed Lab credentials. No accounts or clinical data seeded.
create table public.kawt_lab_staff_accounts (
 user_id uuid primary key references public.profiles(id),username text not null unique check(username=lower(username) and username ~ '^[a-z][a-z0-9._-]{2,39}$'),
 active boolean not null default true,generation int not null default 1,revision int not null default 1,
 created_by uuid not null references public.profiles(id),created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create table public.kawt_lab_staff_sessions (
 user_id uuid not null references public.kawt_lab_staff_accounts(user_id),session_id uuid not null,generation int not null,created_at timestamptz not null default now(),primary key(user_id,session_id)
);
alter table public.kawt_lab_staff_accounts enable row level security;
alter table public.kawt_lab_staff_sessions enable row level security;
revoke all on public.kawt_lab_staff_accounts,public.kawt_lab_staff_sessions from anon,authenticated;
grant select,insert,update on public.kawt_lab_staff_accounts to authenticated;
create policy managed_lab_staff_read on public.kawt_lab_staff_accounts for select to authenticated using(user_id=auth.uid() or public.has_role(array['admin']::public.app_role[]));
create policy managed_lab_staff_manage on public.kawt_lab_staff_accounts for all to authenticated using(public.has_role(array['admin']::public.app_role[])) with check(public.has_role(array['admin']::public.app_role[]));
-- Session registration is server-only. Existing email-based accounts keep their grants.
create function public.kawt_lab_session_allowed() returns boolean language sql stable security definer set search_path='' as $$
 select not exists(select 1 from public.kawt_lab_staff_accounts a where a.user_id=auth.uid()) or exists(
  select 1 from public.kawt_lab_staff_accounts a join public.kawt_lab_staff_sessions s on s.user_id=a.user_id and s.generation=a.generation
  where a.user_id=auth.uid() and a.active and s.session_id::text=coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'session_id','')
 )
$$;
revoke all on function public.kawt_lab_session_allowed() from public,anon;
grant execute on function public.kawt_lab_session_allowed() to authenticated;
create or replace function public.kawt_lab_allowed(write_access boolean) returns boolean language sql stable security definer set search_path='' as $$
 select public.has_role(array['admin']::public.app_role[]) or (public.kawt_lab_session_allowed() and exists(select 1 from public.kawt_lab_access a join public.profiles p on p.id=a.user_id where a.user_id=auth.uid() and a.active and p.role='donor' and (not write_access or a.access='operator')))
$$;
create or replace function public.kawt_lab_scope_allowed(write_access boolean,lab_name text) returns boolean language sql stable security definer set search_path='' as $$
 select public.has_role(array['admin']::public.app_role[]) or (public.kawt_lab_session_allowed() and exists(select 1 from public.kawt_lab_access a join public.profiles p on p.id=a.user_id where a.user_id=auth.uid() and a.active and p.role='donor' and a.laboratory_key=lower(btrim(lab_name)) and (not write_access or a.access='operator')))
$$;
create table public.kawt_lab_duty (
 id uuid primary key default gen_random_uuid(),user_id uuid not null references public.profiles(id),laboratory_name text not null,shift text not null check(shift in ('morning','evening','night')),
 started_at timestamptz not null default now(),ended_at timestamptz,end_reason text not null default '',check(ended_at is null or ended_at>=started_at)
);
create unique index kawt_lab_one_open_duty on public.kawt_lab_duty(user_id) where ended_at is null;
alter table public.kawt_lab_duty enable row level security;
revoke all on public.kawt_lab_duty from anon,authenticated;
grant select on public.kawt_lab_duty to authenticated;
create policy lab_duty_read on public.kawt_lab_duty for select to authenticated using(public.has_role(array['admin']::public.app_role[]) or (user_id=auth.uid() and public.kawt_lab_session_allowed()));
-- Duty writes are server-only and use authenticated actor identity and server time.
create table public.kawt_lab_referral_partners (
 id uuid primary key default gen_random_uuid(),name text not null unique check(length(btrim(name)) between 1 and 160),source_reference text not null check(length(btrim(source_reference)) between 1 and 300),active boolean not null default true,created_by uuid not null references public.profiles(id),created_at timestamptz not null default now()
);
alter table public.kawt_lab_referral_partners enable row level security;
revoke all on public.kawt_lab_referral_partners from anon,authenticated;
grant select,insert,update on public.kawt_lab_referral_partners to authenticated;
create policy lab_partner_read on public.kawt_lab_referral_partners for select to authenticated using(public.has_role(array['admin']::public.app_role[]) or public.kawt_lab_allowed(true));
create policy lab_partner_manage on public.kawt_lab_referral_partners for all to authenticated using(public.has_role(array['admin']::public.app_role[])) with check(public.has_role(array['admin']::public.app_role[]));
create function public.kawt_lab_doctor_options() returns table(id uuid,name text,specialty text,service_group text,status text) language plpgsql stable security definer set search_path='' as $$
begin
 if not public.kawt_lab_allowed(true) then raise insufficient_privilege;end if;
 return query select d.id,d.name,d.specialty,d.service_group,d.status from public.kawt_mc_doctors d where d.status<>'inactive' order by d.name;
end $$;
revoke all on function public.kawt_lab_doctor_options() from public,anon;
grant execute on function public.kawt_lab_doctor_options() to authenticated;
alter table public.kawt_lab_visits drop constraint kawt_lab_visits_referral_source_check;
alter table public.kawt_lab_visits add constraint kawt_lab_visits_referral_source_check check(referral_source in ('IN_HOUSE','MOU','URGENT_CARE','EXTERNAL','WALK_IN'));
create function public.kawt_lab_partner_audit() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.audit_log(actor_id,event_name,entity,entity_id,details) values(auth.uid(),'LAB_MOU_PARTNER_CHANGED','kawt_lab_referral_partners',new.id::text,jsonb_build_object('action',tg_op,'name',new.name,'source_reference',new.source_reference));return new;
end $$;
create trigger lab_partner_audit after insert or update on public.kawt_lab_referral_partners for each row execute function public.kawt_lab_partner_audit();
-- New entry-only IDs cannot edit historical/aggregate source summaries, even
-- through a direct API call. Existing source-editor grants retain their scope.
create function public.kawt_lab_source_write_allowed() returns boolean language sql stable security definer set search_path='' as $$
 select public.has_role(array['admin']::public.app_role[]) or not exists(select 1 from public.kawt_lab_staff_accounts where user_id=auth.uid())
$$;
revoke all on function public.kawt_lab_source_write_allowed() from public,anon;
grant execute on function public.kawt_lab_source_write_allowed() to authenticated;
create policy managed_staff_no_source_insert on public.kawt_lab_reports as restrictive for insert to authenticated with check(public.kawt_lab_source_write_allowed());
create policy managed_staff_no_source_update on public.kawt_lab_reports as restrictive for update to authenticated using(public.kawt_lab_source_write_allowed()) with check(public.kawt_lab_source_write_allowed());
