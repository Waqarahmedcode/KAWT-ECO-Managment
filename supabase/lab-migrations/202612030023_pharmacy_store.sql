-- Independent pharmacy/ERP source records. Camp pharmacy remains unchanged.
create table public.kawt_pharmacy_access (
 user_id uuid primary key references public.profiles(id),access text not null check(access in ('operator','viewer')),
 active boolean not null default true,revision int not null default 1,granted_by uuid references public.profiles(id),changed_at timestamptz not null default now()
);
create function public.kawt_pharmacy_allowed(write_access boolean default false) returns boolean language sql stable security definer set search_path='' as $$
 select public.has_role(array['admin','pharmacist']::public.app_role[]) or exists(select 1 from public.kawt_pharmacy_access a join public.profiles p on p.id=a.user_id where a.user_id=(select auth.uid()) and p.role='donor' and a.active and (not write_access or a.access='operator'));
$$;
revoke all on function public.kawt_pharmacy_allowed(boolean) from public,anon;
grant execute on function public.kawt_pharmacy_allowed(boolean) to authenticated;
alter table public.kawt_pharmacy_access enable row level security;
revoke all on public.kawt_pharmacy_access from anon,authenticated;
grant select,insert,update on public.kawt_pharmacy_access to authenticated;
create policy kawt_pharmacy_access_read on public.kawt_pharmacy_access for select to authenticated using(user_id=(select auth.uid()) or public.has_role(array['admin']::public.app_role[]));
create policy kawt_pharmacy_access_manage on public.kawt_pharmacy_access for all to authenticated using(public.has_role(array['admin']::public.app_role[])) with check(public.has_role(array['admin']::public.app_role[]) and (not active or exists(select 1 from public.profiles p where p.id=user_id and p.role='donor')));
create table public.kawt_pharmacy_requests (
 id uuid primary key default gen_random_uuid(),user_id uuid not null references public.profiles(id),status text not null default 'pending' check(status in ('pending','approved','rejected')),
 reason text not null default '',created_at timestamptz not null default now(),decided_by uuid references public.profiles(id),decided_at timestamptz
);
create unique index kawt_pharmacy_pending_request on public.kawt_pharmacy_requests(user_id) where status='pending';
alter table public.kawt_pharmacy_requests enable row level security;
revoke all on public.kawt_pharmacy_requests from anon,authenticated;
grant select,insert,update on public.kawt_pharmacy_requests to authenticated;
create policy kawt_pharmacy_request_read on public.kawt_pharmacy_requests for select to authenticated using(user_id=(select auth.uid()) or public.has_role(array['admin']::public.app_role[]));
create policy kawt_pharmacy_request_insert on public.kawt_pharmacy_requests for insert to authenticated with check(user_id=(select auth.uid()) and status='pending' and decided_by is null and decided_at is null and reason='' and public.has_role(array['donor']::public.app_role[]));
create policy kawt_pharmacy_request_update on public.kawt_pharmacy_requests for update to authenticated using(public.has_role(array['admin']::public.app_role[])) with check(public.has_role(array['admin']::public.app_role[]));

create table public.kawt_pharmacy_items (
 id uuid primary key,generic_name text not null check(length(btrim(generic_name)) between 1 and 180),brand_name text not null default '',medicine_name text not null,
 strength text not null default '',unit text not null check(length(btrim(unit)) between 1 and 40),batch_code text not null default '',expiry_date date,supplier text not null default '',active boolean not null default true,
 revision int not null default 1,creation_hash text not null,created_by uuid not null references public.profiles(id),updated_by uuid not null references public.profiles(id),created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create unique index kawt_pharmacy_item_identity on public.kawt_pharmacy_items(lower(btrim(generic_name)),lower(btrim(brand_name)),lower(btrim(medicine_name)),lower(btrim(strength)),lower(btrim(unit)),lower(btrim(batch_code)),coalesce(expiry_date,'1900-01-01'::date));
create table public.kawt_pharmacy_stock (
 id uuid primary key,item_id uuid not null references public.kawt_pharmacy_items(id),service_date date not null,
 kind text not null check(kind in ('opening','receipt','issue','return_in','return_out','wastage','adjustment','count')),quantity bigint not null check(quantity between -1000000000 and 1000000000),
 delta bigint generated always as(case when kind='count' then 0 when kind in ('issue','return_out','wastage') then -quantity else quantity end) stored,
 source_reference text not null check(length(btrim(source_reference)) between 1 and 300),source_path text,source_key text,notes text not null default '',voided boolean not null default false,
 revision int not null default 1,creation_hash text not null,created_by uuid not null references public.profiles(id),updated_by uuid not null references public.profiles(id),created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 check(kind='adjustment' or quantity>=0),check(kind='count' or quantity<>0),check(not voided or length(btrim(notes))>0)
);
create unique index kawt_pharmacy_source_row on public.kawt_pharmacy_stock(source_key) where source_key is not null;
create index on public.kawt_pharmacy_stock(item_id,service_date) where not voided;
create table public.kawt_pharmacy_finance (
 id uuid primary key,period_kind text not null check(period_kind in ('day','month','custom')),period_start date not null,period_end date not null check(period_end>=period_start and period_end-period_start<=3660),
 revenue_minor bigint check(revenue_minor between -100000000000 and 100000000000),collections_minor bigint check(collections_minor between -100000000000 and 100000000000),purchases_minor bigint check(purchases_minor between -100000000000 and 100000000000),cost_of_sales_minor bigint check(cost_of_sales_minor between -100000000000 and 100000000000),expenses_minor bigint check(expenses_minor between -100000000000 and 100000000000),
 source_reference text not null check(length(btrim(source_reference)) between 1 and 300),source_path text,notes text not null default '',voided boolean not null default false,
 revision int not null default 1,creation_hash text not null,created_by uuid not null references public.profiles(id),updated_by uuid not null references public.profiles(id),created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 check(period_kind<>'day' or period_start=period_end),check(period_kind<>'month' or (period_start=date_trunc('month',period_start)::date and period_end=(period_start+interval '1 month - 1 day')::date)),
 check(num_nonnulls(revenue_minor,collections_minor,purchases_minor,cost_of_sales_minor,expenses_minor)>0),check(not voided or length(btrim(notes))>0)
);
create unique index kawt_pharmacy_finance_period on public.kawt_pharmacy_finance(period_start,period_end) where not voided;
create table public.kawt_pharmacy_audit (
 id bigint generated always as identity primary key,entity text not null,entity_id text not null,actor_id uuid references public.profiles(id),action text not null,previous jsonb,current_value jsonb not null,changed_at timestamptz not null default now()
);
create function public.kawt_pharmacy_stamp() returns trigger language plpgsql security definer set search_path='' as $$
declare skip_id uuid;smallest numeric;largest numeric;
begin
 if tg_table_name='kawt_pharmacy_access' then
  if new.active and not exists(select 1 from public.profiles p join auth.users u on u.id=p.id where p.id=new.user_id and p.role='donor' and u.email_confirmed_at is not null) then raise exception 'Use an existing verified dedicated staff account';end if;
  new.granted_by=auth.uid();new.changed_at=clock_timestamp();new.revision=case when tg_op='INSERT' then 1 else old.revision+1 end;
  return new;
 end if;
 if tg_table_name='kawt_pharmacy_items' then
  if tg_op='UPDATE' and new.unit<>old.unit and exists(select 1 from public.kawt_pharmacy_stock where item_id=old.id and not voided) then raise exception 'Use a new medicine lot when the stock unit changes';end if;
 end if;
 if tg_op='INSERT' then new.created_by=auth.uid();new.updated_by=auth.uid();new.revision=1;
 else
  if new.id<>old.id then raise exception 'Record identity cannot change';end if;
  new.created_by=old.created_by;new.created_at=old.created_at;new.creation_hash=old.creation_hash;new.updated_by=auth.uid();new.updated_at=clock_timestamp();new.revision=old.revision+1;skip_id=old.id;
 end if;
 if tg_table_name='kawt_pharmacy_stock' then
  if tg_op='UPDATE' and new.item_id<>old.item_id then raise exception 'Cancel the old stock entry before changing its medicine';end if;
  perform pg_advisory_xact_lock(hashtext('kawt-pharmacy-stock:'||new.item_id::text));
  with entries as (
   select service_date,delta from public.kawt_pharmacy_stock where item_id=new.item_id and not voided and id is distinct from skip_id
   union all select new.service_date,case when new.kind='count' then 0 when new.kind in ('issue','return_out','wastage') then -new.quantity else new.quantity end where not new.voided
  ),daily as(select service_date,sum(delta) delta from entries group by service_date),running as(select sum(delta) over(order by service_date) balance from daily)
  select min(balance),max(balance) into smallest,largest from running;
  if smallest<0 then raise exception 'This would make recorded stock negative. Enter the source opening stock/receipt first.';end if;
  if largest>1000000000000 then raise exception 'Recorded stock is outside the supported range';end if;
 end if;
 return new;
end $$;
create function public.kawt_pharmacy_audit_change() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.kawt_pharmacy_audit(entity,entity_id,actor_id,action,previous,current_value) values(tg_table_name,coalesce(to_jsonb(new)->>'id',to_jsonb(new)->>'user_id'),auth.uid(),tg_op,case when tg_op='UPDATE' then to_jsonb(old) else null end,to_jsonb(new));return new;
end $$;
revoke all on function public.kawt_pharmacy_stamp(),public.kawt_pharmacy_audit_change() from public;
do $$ declare t text;begin
 foreach t in array array['kawt_pharmacy_items','kawt_pharmacy_stock','kawt_pharmacy_finance'] loop
  execute format('alter table public.%I enable row level security',t);execute format('revoke all on public.%I from anon,authenticated',t);execute format('grant select,insert,update on public.%I to authenticated',t);
  execute format('create policy %I on public.%I for select to authenticated using(public.kawt_pharmacy_allowed(true))',t||'_read',t);
  execute format('create policy %I on public.%I for insert to authenticated with check(public.kawt_pharmacy_allowed(true))',t||'_insert',t);
  execute format('create policy %I on public.%I for update to authenticated using(public.kawt_pharmacy_allowed(true)) with check(public.kawt_pharmacy_allowed(true))',t||'_update',t);
 end loop;
 foreach t in array array['kawt_pharmacy_items','kawt_pharmacy_stock','kawt_pharmacy_finance','kawt_pharmacy_access'] loop
  execute format('create trigger pharmacy_stamp before insert or update on public.%I for each row execute function public.kawt_pharmacy_stamp()',t);
  execute format('create trigger pharmacy_audit after insert or update on public.%I for each row execute function public.kawt_pharmacy_audit_change()',t);
 end loop;
 create trigger pharmacy_request_audit after insert or update on public.kawt_pharmacy_requests for each row execute function public.kawt_pharmacy_audit_change();
end $$;
alter table public.kawt_pharmacy_audit enable row level security;
revoke all on public.kawt_pharmacy_audit from anon,authenticated;
grant select on public.kawt_pharmacy_audit to authenticated;
create policy kawt_pharmacy_audit_read on public.kawt_pharmacy_audit for select to authenticated using(public.kawt_pharmacy_allowed(true));

-- Aggregates for assigned viewers omit patient data, source files and notes.
create function public.kawt_pharmacy_summary(from_date date,to_date date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or not public.kawt_pharmacy_allowed(false) then raise insufficient_privilege;end if;
 if from_date is null or to_date is null or from_date>to_date or to_date-from_date>3660 then raise invalid_parameter_value;end if;
 select jsonb_build_object(
 'inventory',coalesce((select jsonb_agg(row_to_json(r)) from(
  select i.id,i.generic_name,i.brand_name,i.medicine_name,i.strength,i.unit,i.batch_code,i.expiry_date,i.active,
   coalesce((select sum(s.delta) from public.kawt_pharmacy_stock s where s.item_id=i.id and not s.voided and s.service_date<=to_date),0) as balance,
   (select max(service_date) from public.kawt_pharmacy_stock s where s.item_id=i.id and not s.voided and s.service_date<=to_date) as last_entry,
   (select jsonb_build_object('date',s.service_date,'quantity',s.quantity,'difference',s.quantity-coalesce((select sum(x.delta) from public.kawt_pharmacy_stock x where x.item_id=i.id and not x.voided and x.service_date<=s.service_date),0)) from public.kawt_pharmacy_stock s where s.item_id=i.id and s.kind='count' and not s.voided and s.service_date<=to_date order by s.service_date desc,s.updated_at desc limit 1) as physical_count
  from public.kawt_pharmacy_items i order by lower(i.generic_name),lower(i.brand_name),i.batch_code
 )r),'[]'::jsonb),
 'financial_sources',coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'period_kind',f.period_kind,'period_start',f.period_start,'period_end',f.period_end,'revenue_minor',f.revenue_minor,'collections_minor',f.collections_minor,'purchases_minor',f.purchases_minor,'cost_of_sales_minor',f.cost_of_sales_minor,'expenses_minor',f.expenses_minor,'voided',false,'revision',f.revision)) from public.kawt_pharmacy_finance f where not f.voided and f.period_start<=to_date and f.period_end>=from_date),'[]'::jsonb)) into result;
 return result;
end $$;
revoke all on function public.kawt_pharmacy_summary(date,date) from public,anon;
grant execute on function public.kawt_pharmacy_summary(date,date) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('private-pharmacy-sources','private-pharmacy-sources',false,8388608,array['application/pdf','image/png','image/jpeg','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','text/csv']);
create policy kawt_pharmacy_files_read on storage.objects for select to authenticated using(bucket_id='private-pharmacy-sources' and public.kawt_pharmacy_allowed(true));
create policy kawt_pharmacy_files_insert on storage.objects for insert to authenticated with check(bucket_id='private-pharmacy-sources' and public.kawt_pharmacy_allowed(true));
create policy kawt_pharmacy_files_guard_read on storage.objects as restrictive for select to authenticated using(bucket_id<>'private-pharmacy-sources' or public.kawt_pharmacy_allowed(true));
create policy kawt_pharmacy_files_guard_insert on storage.objects as restrictive for insert to authenticated with check(bucket_id<>'private-pharmacy-sources' or public.kawt_pharmacy_allowed(true));
create policy kawt_pharmacy_files_guard_update on storage.objects as restrictive for update to authenticated using(bucket_id<>'private-pharmacy-sources') with check(bucket_id<>'private-pharmacy-sources');
create policy kawt_pharmacy_files_guard_delete on storage.objects as restrictive for delete to authenticated using(bucket_id<>'private-pharmacy-sources');
create policy kawt_pharmacy_files_anon on storage.objects as restrictive for all to anon using(bucket_id<>'private-pharmacy-sources') with check(bucket_id<>'private-pharmacy-sources');
create policy kawt_pharmacy_bucket_guard_update on storage.buckets as restrictive for update to authenticated using(id<>'private-pharmacy-sources' or public.has_role(array['admin']::public.app_role[])) with check(id<>'private-pharmacy-sources' or (public.has_role(array['admin']::public.app_role[]) and public=false));
create policy kawt_pharmacy_bucket_guard_delete on storage.buckets as restrictive for delete to authenticated using(id<>'private-pharmacy-sources');
