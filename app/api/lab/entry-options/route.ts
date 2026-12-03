import { z } from 'zod';
import { labTransaction } from '@/lib/laboratory-server';
import { actorTransaction,sameOrigin } from '@/lib/actor-db';
import { onboardingBody,onboardingError,onboardingHeaders } from '@/lib/laboratory-onboarding-server';
export async function GET(){try{
 const data=await labTransaction(true,async db=>({doctors:(await db.query('select * from public.kawt_lab_doctor_options()')).rows,partners:(await db.query('select id,name from public.kawt_lab_referral_partners where active order by name')).rows}));return Response.json(data,{headers:onboardingHeaders});
}catch(error){return onboardingError(error);}}
export async function POST(request:Request){try{
 sameOrigin(request);const v=z.object({name:z.string().trim().min(1).max(160),source_reference:z.string().trim().min(1).max(300)}).strict().parse(await onboardingBody(request));
 await actorTransaction(['admin'],async(db,actor)=>{await db.query('insert into public.kawt_lab_referral_partners(name,source_reference,created_by) values($1,$2,$3)',[v.name,v.source_reference,actor.id]);});return Response.json({saved:true},{headers:onboardingHeaders});
}catch(error){return onboardingError(error);}}
