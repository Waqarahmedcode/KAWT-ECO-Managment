import { staffLogin,sessionId } from '@/lib/lab-staff';
import { getSupabase } from '@/lib/supabase';
import { getPool } from '@/lib/db';
import { sameOrigin } from '@/lib/actor-db';
import { onboardingBody,onboardingError,onboardingHeaders } from '@/lib/laboratory-onboarding-server';
export async function POST(request:Request){
 try{
  sameOrigin(request);const v=staffLogin.parse(await onboardingBody(request)),db=await getPool().connect();
  try{
   const row=(await db.query("select a.user_id,a.generation,u.email from public.kawt_lab_staff_accounts a join auth.users u on u.id=a.user_id join public.kawt_lab_access g on g.user_id=a.user_id join public.profiles p on p.id=a.user_id where a.username=$1 and a.active and g.active and p.role='donor'",[v.username])).rows[0];
   const auth=await getSupabase();
   // Always perform provider authentication, including unknown IDs. The provider
   // supplies password hashing and its normal authentication rate limits.
   const result=await auth.auth.signInWithPassword({email:row?.email??'unknown-managed-staff@staff.invalid',password:v.password});
   const token=result.data.session?.access_token,id=token?sessionId(token):null;
   if(result.error||!row||result.data.user?.id!==row.user_id||!id)return Response.json({error:'Unable to sign in. Check your Staff ID and password.'},{status:400,headers:onboardingHeaders});
   await db.query('BEGIN');await db.query('select user_id from public.kawt_lab_staff_accounts where user_id=$1 for update',[row.user_id]);
   const active=(await db.query('select 1 from public.kawt_lab_staff_accounts a join public.kawt_lab_access g on g.user_id=a.user_id where a.user_id=$1 and a.generation=$2 and a.active and g.active',[row.user_id,row.generation])).rowCount;
   if(!active){await db.query('ROLLBACK');await auth.auth.signOut();return Response.json({error:'Access changed. Ask the administrator.'},{status:403,headers:onboardingHeaders});}
   await db.query('insert into public.kawt_lab_staff_sessions(user_id,session_id,generation) values($1,$2,$3) on conflict do nothing',[row.user_id,id,row.generation]);await db.query('COMMIT');
   return Response.json({authenticated:true},{headers:onboardingHeaders});
  }catch(error){await db.query('ROLLBACK');throw error;}finally{db.release();}
 }catch(error){return onboardingError(error);}
}
