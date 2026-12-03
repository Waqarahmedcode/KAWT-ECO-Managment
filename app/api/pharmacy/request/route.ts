import { actorTransaction,allRoles,sameOrigin } from '@/lib/actor-db';
import { onboardingError,onboardingHeaders } from '@/lib/laboratory-onboarding-server';
export async function GET(){
 try{const result=await actorTransaction(allRoles,async(db,actor)=>({actor,grant:(await db.query('select access,active from public.kawt_pharmacy_access where user_id=$1',[actor.id])).rows[0]??null,requests:(await db.query('select id,status,created_at,decided_at from public.kawt_pharmacy_requests where user_id=$1 order by created_at desc limit 20',[actor.id])).rows}));return Response.json(result,{headers:onboardingHeaders});}catch(error){return onboardingError(error);}
}
export async function POST(request:Request){
 try{sameOrigin(request);const result=await actorTransaction(allRoles,async(db,actor)=>{
  if(actor.role!=='donor')throw new Error('FORBIDDEN');
  const inserted=(await db.query("insert into public.kawt_pharmacy_requests(user_id) values($1) on conflict(user_id) where status='pending' do nothing returning id,status",[actor.id])).rows[0];
  return inserted??(await db.query("select id,status from public.kawt_pharmacy_requests where user_id=$1 and status='pending'",[actor.id])).rows[0];
 });return Response.json(result,{headers:onboardingHeaders});}catch(error){return onboardingError(error);}
}
