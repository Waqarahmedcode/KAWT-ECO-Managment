import { z } from 'zod';
import { actorTransaction,sameOrigin } from '@/lib/actor-db';
import { requireRole } from '@/lib/auth';
import { getPool } from '@/lib/db';
import { onboardingBody,onboardingError,onboardingHeaders } from '@/lib/laboratory-onboarding-server';
export async function GET(){
 try{
  const result=await actorTransaction(['admin'],async db=>({
   grants:(await db.query('select a.*,p.email,p.display_name from public.kawt_pharmacy_access a join public.profiles p on p.id=a.user_id order by a.changed_at desc limit 501')).rows,
   requests:(await db.query("select r.*,p.email,p.display_name from public.kawt_pharmacy_requests r join public.profiles p on p.id=r.user_id where r.status='pending' order by r.created_at limit 501")).rows,
  }));return Response.json({...result,grants:result.grants.slice(0,500),requests:result.requests.slice(0,500)},{headers:onboardingHeaders});
 }catch(error){return onboardingError(error);}
}
const input=z.object({email:z.string().trim().email(),access:z.enum(['operator','viewer']),active:z.boolean(),revision:z.number().int().positive().nullable(),request_id:z.uuid().optional(),reject:z.boolean().optional(),reason:z.string().trim().max(1000).optional()}).strict();
export async function POST(request:Request){
 let db;
 try{
  sameOrigin(request);const actor=await requireRole(['admin']),v=input.parse(await onboardingBody(request));db=await getPool().connect();await db.query('BEGIN');
  const users=(await db.query("select p.id from public.profiles p join auth.users u on u.id=p.id where lower(u.email)=lower($1) and p.role='donor' and u.email_confirmed_at is not null",[v.email])).rows;
  if(users.length!==1)throw Object.assign(new Error('Use an existing verified dedicated staff account.'),{code:'P0001'});
  const id=users[0].id;await db.query('SET LOCAL ROLE authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,true)",[actor.user.id]);
  if(v.reject){
   if(!v.request_id||!v.reason)throw Object.assign(new Error('Choose a pending request and enter the rejection reason.'),{code:'P0001'});
   const rejected=await db.query("update public.kawt_pharmacy_requests set status='rejected',reason=$1,decided_by=$2,decided_at=now() where id=$3 and user_id=$4 and status='pending'",[v.reason,actor.user.id,v.request_id,id]);
   if(rejected.rowCount!==1)throw Object.assign(new Error('Request changed; reload.'),{code:'23505'});
   await db.query('COMMIT');return Response.json({saved:true},{headers:onboardingHeaders});
  }
  await db.query('select pg_advisory_xact_lock(hashtext($1))',['pharmacy-access:'+id]);
  const current=(await db.query('select revision from public.kawt_pharmacy_access where user_id=$1 for update',[id])).rows[0];
  if((current?.revision??null)!==v.revision)throw Object.assign(new Error('CONFLICT'),{code:'23505'});
  await db.query('insert into public.kawt_pharmacy_access(user_id,access,active) values($1,$2,$3) on conflict(user_id) do update set access=excluded.access,active=excluded.active',[id,v.access,v.active]);
  if(v.request_id){const changed=await db.query("update public.kawt_pharmacy_requests set status='approved',decided_by=$1,decided_at=now() where id=$2 and user_id=$3 and status='pending'",[actor.user.id,v.request_id,id]);if(changed.rowCount!==1)throw Object.assign(new Error('Request changed; reload.'),{code:'23505'});}
  await db.query('COMMIT');return Response.json({saved:true},{headers:onboardingHeaders});
 }catch(error){await db?.query('ROLLBACK').catch(()=>{});return onboardingError(error);}finally{db?.release();}
}
