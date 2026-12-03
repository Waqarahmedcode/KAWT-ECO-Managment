import { z } from 'zod';
import { sameOrigin } from '@/lib/actor-db';
import { periodInput } from '@/lib/departments';
import { pharmacyItemInput,pharmacyStockInput,pharmacyFinanceInput } from '@/lib/pharmacy';
import { pharmacyTransaction,pharmacySummary,savePharmacyRecord } from '@/lib/pharmacy-server';
import { onboardingBody,onboardingError,onboardingHeaders } from '@/lib/laboratory-onboarding-server';
export const dynamic='force-dynamic';
export async function GET(request:Request){
 try{
  const q=new URL(request.url).searchParams,range=periodInput.parse({start:q.get('start'),end:q.get('end')});
  const data=await pharmacyTransaction(false,async(db,actor,canWrite)=>({actor,canWrite,range,...await pharmacySummary(db,range.start,range.end),
   items:canWrite?(await db.query('select *,expiry_date::text as expiry_date from public.kawt_pharmacy_items order by lower(generic_name),lower(brand_name),batch_code limit 1000')).rows:[],
   stock:canWrite?(await db.query('select *,service_date::text as service_date from public.kawt_pharmacy_stock s where service_date between $1 and $2 order by s.service_date desc,s.created_at desc limit 501',[range.start,range.end])).rows:[],
   reports:canWrite?(await db.query('select *,period_start::text as period_start,period_end::text as period_end from public.kawt_pharmacy_finance f where period_start<=$2 and period_end>=$1 order by f.period_start desc limit 501',[range.start,range.end])).rows:[],
  }));
  return Response.json({...data,stock:data.stock.slice(0,500),reports:data.reports.slice(0,500),truncated:data.stock.length>500||data.reports.length>500||data.items.length===1000},{headers:onboardingHeaders});
 }catch(error){return onboardingError(error);}
}
const input=z.discriminatedUnion('kind',[
 z.object({kind:z.literal('item'),value:pharmacyItemInput}),z.object({kind:z.literal('stock'),value:pharmacyStockInput}),z.object({kind:z.literal('finance'),value:pharmacyFinanceInput}),
]);
export async function POST(request:Request){
 try{sameOrigin(request);const parsed=input.parse(await onboardingBody(request));const saved=await pharmacyTransaction(true,(db,actor)=>savePharmacyRecord(db,actor,parsed.kind,parsed.value));return Response.json(saved,{headers:onboardingHeaders});}
 catch(error){return onboardingError(error);}
}
