import { z } from 'zod';
import { sameOrigin } from '@/lib/actor-db';
import { requireLabAccess } from '@/lib/laboratory-server';
import { getPool } from '@/lib/db';
import { onboardingBody,onboardingError,onboardingHeaders } from '@/lib/laboratory-onboarding-server';
export async function GET(request:Request){try{
 const actor=await requireLabAccess(),db=await getPool().connect();try{
 const q=new URL(request.url).searchParams,start=q.get('start'),end=q.get('end');
 const rows=actor.access==='admin'?(await db.query("select d.*,p.display_name,a.username from public.kawt_lab_duty d join public.profiles p on p.id=d.user_id left join public.kawt_lab_staff_accounts a on a.user_id=d.user_id where d.ended_at is null or (d.started_at at time zone 'Asia/Karachi')::date between $1::date and $2::date order by d.started_at desc limit 500",[start,end])).rows:(await db.query('select * from public.kawt_lab_duty where user_id=$1 and ended_at is null',[actor.user.id])).rows;
 const staff=actor.access==='admin'?(await db.query("select g.user_id,p.display_name,g.laboratory_name,a.username from public.kawt_lab_access g join public.profiles p on p.id=g.user_id left join public.kawt_lab_staff_accounts a on a.user_id=g.user_id where g.active and p.role='donor' and (a.active is null or a.active) order by p.display_name limit 500")).rows:[];return Response.json({rows,staff,scope:actor.access==='admin'?'admin':'self'},{headers:onboardingHeaders});}finally{db.release();}
}catch(error){return onboardingError(error);}}
export async function POST(request:Request){let db;try{
 sameOrigin(request);const actor=await requireLabAccess(true),v=z.object({action:z.enum(['start','end']),shift:z.enum(['morning','evening','night']).optional()}).strict().parse(await onboardingBody(request));
 db=await getPool().connect();await db.query('BEGIN');await db.query('select pg_advisory_xact_lock(hashtext($1))',['lab-duty:'+actor.user.id]);
 if(v.action==='start'){
 if(!v.shift)throw Object.assign(new Error('Choose your shift before starting duty.'),{code:'P0001'});
 await db.query('insert into public.kawt_lab_duty(user_id,laboratory_name,shift) values($1,$2,$3) on conflict(user_id) where ended_at is null do nothing',[actor.user.id,actor.laboratory_name,v.shift]);
 }else await db.query("update public.kawt_lab_duty set ended_at=now(),end_reason='Staff ended duty' where user_id=$1 and ended_at is null",[actor.user.id]);
 await db.query('COMMIT');return Response.json({saved:true},{headers:onboardingHeaders});
}catch(error){await db?.query('ROLLBACK');return onboardingError(error);}finally{db?.release();}}
