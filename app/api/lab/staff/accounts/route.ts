import { randomBytes,randomUUID } from 'node:crypto';
import { requireRole } from '@/lib/auth';
import { actorTransaction,sameOrigin } from '@/lib/actor-db';
import { getPool } from '@/lib/db';
import { credentialManagementAvailable,labAuthAdministrator } from '@/lib/lab-staff-admin';
import { staffAction } from '@/lib/lab-staff';
import { onboardingBody,onboardingError,onboardingHeaders } from '@/lib/laboratory-onboarding-server';
export async function GET(){try{
 const accounts=await actorTransaction(['admin'],async db=>(await db.query('select a.user_id,a.username,a.active,a.revision,p.display_name,g.laboratory_name,g.active as lab_active from public.kawt_lab_staff_accounts a join public.profiles p on p.id=a.user_id join public.kawt_lab_access g on g.user_id=a.user_id order by a.username limit 500')).rows);
 return Response.json({accounts,credentialManagementAvailable:credentialManagementAvailable()},{headers:onboardingHeaders});
}catch(error){return onboardingError(error);}}
export async function POST(request:Request){
 let createdId:string|undefined;const db=await getPool().connect();
 try{
  sameOrigin(request);const actor=await requireRole(['admin']),v=staffAction.parse(await onboardingBody(request));
  const auth=v.action==='create'||v.action==='reset'?labAuthAdministrator():null,password=v.action==='create'||v.action==='reset'?'Aa1!'+randomBytes(18).toString('base64url'):undefined;
  await db.query('BEGIN');await db.query("select set_config('request.jwt.claim.sub',$1,true)",[actor.user.id]);
  if(v.action==='create'){
   await db.query('select pg_advisory_xact_lock(hashtext($1))',['lab-staff-id:'+v.username]);
   if((await db.query('select 1 from public.kawt_lab_staff_accounts where username=$1',[v.username])).rowCount)throw Object.assign(new Error('Staff ID already exists.'),{code:'23505'});
   const email=randomUUID()+'@staff.invalid',result=await auth!.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{full_name:v.full_name,department_portal:'lab'}});
   if(result.error||!result.data.user)throw Object.assign(new Error('Staff account creation is unavailable. Check the configured Auth service.'),{code:'P0001'});
   createdId=result.data.user.id;
   await db.query("insert into public.profiles(id,email,display_name,role) values($1,$2,$3,'donor') on conflict(id) do update set display_name=excluded.display_name",[createdId,email,v.full_name]);
   await db.query('insert into public.kawt_lab_staff_accounts(user_id,username,created_by) values($1,$2,$3)',[createdId,v.username,actor.user.id]);
   await db.query("insert into public.kawt_lab_access(user_id,access,active,granted_by,laboratory_name) values($1,'operator',true,$2,$3)",[createdId,actor.user.id,v.laboratory_name]);
   await db.query("insert into public.audit_log(actor_id,event_name,entity,entity_id,details) values($1,'LAB_STAFF_CREATED','kawt_lab_staff_accounts',$2,$3::jsonb)",[actor.user.id,createdId,JSON.stringify({username:v.username,laboratory_name:v.laboratory_name})]);await db.query('COMMIT');
   return Response.json({created:true,user_id:createdId,username:v.username,password},{headers:onboardingHeaders});
  }
  const current=(await db.query("select a.*,p.role from public.kawt_lab_staff_accounts a join public.profiles p on p.id=a.user_id where a.user_id=$1 for update of a",[v.user_id])).rows[0];
  if(!current||current.role!=='donor')throw new Error('FORBIDDEN');if(current.revision!==v.revision)throw Object.assign(new Error('Account changed. Refresh before saving.'),{code:'23505'});
  // Invalidate all previous sessions before password administration. A reset
  // failure leaves the account disabled rather than restoring old credentials.
  const active=v.action==='enable';
  await db.query('update public.kawt_lab_staff_accounts set active=$2,generation=generation+1,revision=revision+1,updated_at=now() where user_id=$1',[v.user_id,active]);
  await db.query('delete from public.kawt_lab_staff_sessions where user_id=$1',[v.user_id]);
  await db.query("update public.kawt_lab_duty set ended_at=now(),end_reason=$2 where user_id=$1 and ended_at is null",[v.user_id,v.action==='reset'?'Password reset':'Access '+v.action]);
  if(v.action!=='reset')await db.query('update public.kawt_lab_access set active=$2 where user_id=$1',[v.user_id,active]);
  await db.query("insert into public.audit_log(actor_id,event_name,entity,entity_id,details) values($1,'LAB_STAFF_CREDENTIAL_ACTION','kawt_lab_staff_accounts',$2,$3::jsonb)",[actor.user.id,v.user_id,JSON.stringify({action:v.action})]);await db.query('COMMIT');
  if(v.action==='reset'){
   const result=await auth!.auth.admin.updateUserById(v.user_id,{password});if(result.error)throw Object.assign(new Error('Password reset failed; account remains disabled. Retry reset before enabling.'),{code:'P0001'});
   const restored=await db.query('update public.kawt_lab_staff_accounts set active=$2,revision=revision+1,updated_at=now() where user_id=$1 and revision=$3 returning revision',[v.user_id,current.active,current.revision+1]);
   if(!restored.rowCount)throw Object.assign(new Error('Account changed during reset. Refresh; the account was not re-enabled.'),{code:'23505'});
   return Response.json({saved:true,username:current.username,password},{headers:onboardingHeaders});
  }
  return Response.json({saved:true},{headers:onboardingHeaders});
 }catch(error){await db.query('ROLLBACK').catch(()=>{});if(createdId){await labAuthAdministrator().auth.admin.deleteUser(createdId).catch(()=>{});}return onboardingError(error);}finally{db.release();}
}
